import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import metadata from "./plugin.json" with { type: "json" };
import {
  API_VERSION,
  modId,
  settingsFor,
  settingsChange,
} from "./manifest.mjs";
import {
  childPath,
  discover,
  readJson,
  readPackage,
  publishPackage,
  writeJson,
} from "./files.mjs";

export const VERSION = metadata.version;
const message = (error) =>
  error instanceof Error ? error.message : String(error);

function deadline(promise, milliseconds, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(label)), milliseconds);
    }),
  ]).finally(() => clearTimeout(timer));
}

function acquire(root) {
  const file = childPath(root, "runtime.lock");
  const owner = { pid: process.pid, token: randomUUID() };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(file, JSON.stringify(owner), { flag: "wx", mode: 0o600 });
      break;
    } catch (error) {
      if (error.code !== "EEXIST" || attempt)
        throw Error("Mod Manager is already running for this profile.");
      const prior = readFileSync(file, "utf8");
      const record = JSON.parse(prior);
      if (!Number.isInteger(record.pid) || record.pid <= 0)
        throw Error("Invalid runtime lock. Run Doctor.");
      try {
        process.kill(record.pid, 0);
        throw Error("Mod Manager is already running for this profile.");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
      if (readFileSync(file, "utf8") !== prior)
        throw Error("Mod Manager is starting in another process.");
      rmSync(file);
    }
  }
  return () => {
    if (readJson(file, null)?.token === owner.token) rmSync(file);
  };
}

export async function createManager({
  dataRoot,
  capabilities = {},
  timeoutMs = 3000,
}) {
  if (!path.isAbsolute(dataRoot))
    throw Error("An absolute profile data directory is required.");
  mkdirSync(dataRoot, { recursive: true });
  const release = acquire(dataRoot);
  const stateFile = childPath(dataRoot, "state.json");
  const library = childPath(dataRoot, "library");
  const packageRoot = childPath(dataRoot, "packages");
  let state,
    catalog,
    closed = false,
    queue = Promise.resolve();
  const instances = new Map();
  try {
    state = readJson(stateFile, { schema: 1, mods: {} });
    if (
      state.schema !== 1 ||
      !state.mods ||
      typeof state.mods !== "object" ||
      Array.isArray(state.mods)
    )
      throw Error("Unsupported manager state. Saved data has been preserved.");
    for (const [id, value] of Object.entries(state.mods)) {
      modId(id);
      if (
        !value ||
        typeof value.installed !== "boolean" ||
        typeof value.enabled !== "boolean" ||
        (value.installed && !/^[a-f0-9]{64}$/.test(value.digest))
      )
        throw Error("Invalid saved mod state.");
    }
    catalog = discover(library);
    for (const [id, value] of Object.entries(state.mods))
      if (value.installed && value.enabled) await start(id);
  } catch (error) {
    release();
    throw error;
  }

  function installedPackage(id) {
    const saved = state.mods[id];
    if (!saved?.installed) throw Error("Install this mod first.");
    const folder = childPath(packageRoot, id, saved.digest);
    const pkg = readPackage(folder);
    if (pkg.manifest.id !== id || pkg.digest !== saved.digest)
      throw Error("Installed mod verification failed.");
    return { ...pkg, folder };
  }
  function missing(mod) {
    if (mod.apiVersion !== API_VERSION)
      return `Requires mod API ${mod.apiVersion}; this manager supports ${API_VERSION}.`;
    const absent = mod.capabilities.filter(
      (name) => !Object.hasOwn(capabilities, name),
    );
    return absent.length
      ? "Unavailable capabilities: " + absent.join(", ")
      : "";
  }
  async function stop(id) {
    const instance = instances.get(id);
    if (!instance) return;
    instance.scope.abort();
    const errors = [];
    for (const cleanup of instance.cleanups.splice(0).reverse()) {
      try {
        await deadline(
          Promise.resolve().then(cleanup),
          timeoutMs,
          "Cleanup timed out.",
        );
      } catch (error) {
        errors.push(message(error));
      }
    }
    instances.delete(id);
    if (errors.length) {
      instance.status = "error";
      instance.error = "Mod cleanup failed: " + errors.join(" ");
      instances.set(id, instance);
      throw Error(instance.error);
    }
  }
  async function start(id) {
    const instance = {
      scope: new AbortController(),
      cleanups: [],
      status: "starting",
      error: "",
    };
    instances.set(id, instance);
    try {
      const pkg = installedPackage(id);
      instance.manifest = pkg.manifest;
      const unavailable = missing(pkg.manifest);
      if (unavailable) {
        instance.status = "blocked";
        instance.error = unavailable;
        return;
      }
      const settings = settingsFor(pkg.manifest, state.mods[id].settings);
      const dataFile = childPath(dataRoot, "data", id + ".json");
      const assertActive = () => {
        if (instance.scope.signal.aborted) throw Error("This mod has stopped.");
      };
      const onCleanup = (cleanup) => {
        if (typeof cleanup !== "function")
          throw Error("Cleanup must be a function.");
        if (instance.scope.signal.aborted)
          Promise.resolve()
            .then(cleanup)
            .catch(() => {});
        else instance.cleanups.push(cleanup);
      };
      const context = Object.freeze({
        settings: Object.freeze(settings),
        signal: instance.scope.signal,
        onCleanup,
        storage: Object.freeze({
          read: () => {
            assertActive();
            return readJson(dataFile, null);
          },
          write: (value) => {
            assertActive();
            writeJson(dataFile, value);
          },
        }),
        capabilities: Object.freeze(
          Object.fromEntries(
            pkg.manifest.capabilities.map((name) => [name, capabilities[name]]),
          ),
        ),
      });
      const activation = (async () => {
        const loaded = await import(
          pathToFileURL(childPath(pkg.folder, pkg.manifest.entry)).href
        );
        assertActive();
        if (typeof loaded.activate !== "function")
          throw Error("The mod must export activate(context).");
        const cleanup = await loaded.activate(context);
        if (cleanup !== undefined) onCleanup(cleanup);
      })();
      await deadline(activation, timeoutMs, "Mod activation timed out.");
      instance.status = "active";
    } catch (error) {
      let detail = message(error);
      try {
        await stop(id);
      } catch (cleanupError) {
        detail += " " + message(cleanupError);
      }
      instance.status = "error";
      instance.error = detail;
      instances.set(id, instance);
    }
  }
  function snapshot() {
    const ids = new Set([
      ...catalog.packages.keys(),
      ...Object.keys(state.mods).filter((id) => state.mods[id].installed),
    ]);
    const mods = [...ids].sort().map((id) => {
      const saved = state.mods[id];
      const candidate = catalog.packages.get(id);
      const instance = instances.get(id);
      let pkg,
        error = instance?.error ?? "";
      if (saved?.installed) {
        try {
          pkg = installedPackage(id);
        } catch (failure) {
          error = message(failure);
        }
      }
      const metadata = pkg?.manifest ??
        candidate?.manifest ?? {
          id,
          name: id,
          version: "unknown",
          description: "Installed package is unavailable.",
          settings: {},
          capabilities: [],
        };
      let settings = {};
      try {
        settings = settingsFor(metadata, saved?.settings);
      } catch (failure) {
        error = message(failure);
      }
      return {
        ...metadata,
        settingsSchema: metadata.settings,
        settings,
        installed: saved?.installed ?? false,
        enabled: saved?.enabled ?? false,
        status:
          instance?.status ??
          (saved?.installed ? (error ? "error" : "disabled") : "available"),
        error,
        unavailable: missing(metadata),
        updateAvailable: !!(
          saved?.installed &&
          candidate &&
          saved.digest !== candidate.digest
        ),
        availableVersion: candidate?.manifest.version,
      };
    });
    return {
      version: VERSION,
      apiVersion: API_VERSION,
      capabilities: Object.keys(capabilities),
      mods,
      issues: catalog.issues,
    };
  }
  const mutate = (operation) => {
    const next = queue.then(async () => {
      if (closed) throw Error("Mod Manager is shutting down.");
      await operation();
      return snapshot();
    });
    queue = next.catch(() => {});
    return next;
  };
  const commit = (id, value) => {
    const next = { schema: 1, mods: { ...state.mods, [id]: value } };
    writeJson(stateFile, next);
    state = next;
  };
  return {
    snapshot,
    refresh: () =>
      mutate(() => {
        catalog = discover(library);
      }),
    install: (id) =>
      mutate(async () => {
        modId(id);
        catalog = discover(library);
        const pkg = catalog.packages.get(id);
        if (!pkg)
          throw Error("This mod is not available in the local library.");
        const previous = state.mods[id];
        const settings = settingsFor(pkg.manifest, previous?.settings);
        publishPackage(childPath(packageRoot, id), pkg.digest, pkg);
        commit(id, {
          installed: true,
          enabled: previous?.installed ? previous.enabled : true,
          digest: pkg.digest,
          settings,
        });
        await stop(id);
        if (state.mods[id].enabled) await start(id);
      }),
    setEnabled: (id, enabled) =>
      mutate(async () => {
        modId(id);
        if (!state.mods[id]?.installed || typeof enabled !== "boolean")
          throw Error("Invalid mod selection.");
        commit(id, { ...state.mods[id], enabled });
        await stop(id);
        if (enabled) await start(id);
      }),
    setSettings: (id, values) =>
      mutate(async () => {
        modId(id);
        const pkg = installedPackage(id);
        commit(id, {
          ...state.mods[id],
          settings: settingsChange(pkg.manifest, values),
        });
        await stop(id);
        if (state.mods[id].enabled) await start(id);
      }),
    uninstall: (id) =>
      mutate(async () => {
        modId(id);
        if (!state.mods[id]?.installed)
          throw Error("This mod is not installed.");
        commit(id, { ...state.mods[id], installed: false, enabled: false });
        await stop(id);
        rmSync(childPath(packageRoot, id), { recursive: true, force: true });
      }),
    close: async () => {
      await queue;
      if (closed) return;
      closed = true;
      try {
        for (const id of [...instances.keys()]) {
          try {
            await stop(id);
          } catch {
            /* Continue releasing other mods. */
          }
        }
      } finally {
        release();
      }
    },
  };
}
