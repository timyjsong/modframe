import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { runMod } from "./worker-host.mjs";
import metadata from "./plugin.json" with { type: "json" };
import { MOD_ACTIVATION_TIMEOUT_MS } from "./timeouts.mjs";
import { packageTransfer } from "./package-transfer.mjs";
import { importPreparedPackage } from "./package-library.mjs";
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
  (error instanceof Error ? error.message : String(error)).slice(0, 2000);

function acquire(root) {
  const file = childPath(root, "runtime.lock");
  const owner = { pid: process.pid, token: randomUUID() };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(file, JSON.stringify(owner), { flag: "wx", mode: 0o600 });
      break;
    } catch (error) {
      if (error.code !== "EEXIST" || attempt)
        throw Error("Modframe is already running for this profile.");
      const prior = readFileSync(file, "utf8");
      const record = JSON.parse(prior);
      if (!Number.isInteger(record.pid) || record.pid <= 0)
        throw Error("Invalid runtime lock. Run Doctor.");
      try {
        process.kill(record.pid, 0);
        throw Error("Modframe is already running for this profile.");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
      if (readFileSync(file, "utf8") !== prior)
        throw Error("Modframe is starting in another process.");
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
  timeoutMs = MOD_ACTIVATION_TIMEOUT_MS,
  workerStartupTimeoutMs,
  workerUrl,
}) {
  if (!path.isAbsolute(dataRoot))
    throw Error("An absolute profile data directory is required.");
  if (!workerUrl) throw Error("A mod worker entry is required.");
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
  const transfer = packageTransfer();
  const validDigest = (value) =>
    typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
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
        (value.installed && !validDigest(value.digest)) ||
        (value.rollbackDigest !== undefined &&
          !validDigest(value.rollbackDigest)) ||
        (value.pendingUpdate !== undefined &&
          (!value.installed ||
            !value.pendingUpdate ||
            !validDigest(value.pendingUpdate.digest) ||
            (value.pendingUpdate.rollbackDigest !== undefined &&
              !validDigest(value.pendingUpdate.rollbackDigest))))
      )
        throw Error("Invalid saved mod state.");
    }
    catalog = discover(library);
    for (const [id, value] of Object.entries(state.mods)) {
      if (value.pendingUpdate) {
        try {
          verifiedPackage(id, value.pendingUpdate.digest);
          commit(id, {
            ...value,
            digest: value.pendingUpdate.digest,
            rollbackDigest: value.pendingUpdate.rollbackDigest,
            pendingUpdate: undefined,
          });
        } catch (error) {
          instances.set(id, {
            status: "error",
            error:
              "Interrupted update could not be recovered: " + message(error),
          });
          continue;
        }
      }
      if (value.installed && value.enabled) await start(id);
    }
  } catch (error) {
    release();
    throw error;
  }

  function installedPackage(id) {
    const saved = state.mods[id];
    if (!saved?.installed) throw Error("Install this mod first.");
    return verifiedPackage(id, saved.digest);
  }
  function verifiedPackage(id, digest) {
    const folder = childPath(packageRoot, id, digest);
    const pkg = readPackage(folder);
    if (pkg.manifest.id !== id || pkg.digest !== digest)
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
    try {
      await instance.worker?.stop();
      instances.delete(id);
    } catch (error) {
      instance.worker = null;
      instance.status = "error";
      instance.error = message(error);
      throw error;
    }
  }
  async function start(id) {
    const instance = { status: "starting", error: "", worker: null };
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
      instance.worker = runMod({
        workerUrl,
        timeoutMs,
        workerStartupTimeoutMs,
        onProgress: (startup) => {
          instance.startup = startup;
        },
        entry: childPath(pkg.folder, pkg.manifest.entry),
        modId: id,
        settings: settingsFor(pkg.manifest, state.mods[id].settings),
        capabilities: Object.fromEntries(
          pkg.manifest.capabilities.map((name) => [name, capabilities[name]]),
        ),
        dataFile: childPath(dataRoot, "data", id + ".json"),
        onFailure(error) {
          instance.status = "error";
          instance.error = message(error);
          // Asynchronous callback failures must also release the worker.
          instance.worker?.stop().catch(() => {});
        },
      });
      await instance.worker.ready;
      instance.status = "active";
    } catch (error) {
      let detail = message(error);
      try {
        await stop(id);
      } catch (cleanupError) {
        instance.cleanupFailed = true;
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
      let rollbackVersion, rollbackError;
      if (saved?.installed && saved.rollbackDigest) {
        try {
          rollbackVersion = verifiedPackage(id, saved.rollbackDigest).manifest
            .version;
        } catch {
          rollbackError =
            "The previous package failed verification. Rollback is unavailable.";
        }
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
        startup: instance?.startup,
        unavailable: missing(metadata),
        updateAvailable: !!(
          saved?.installed &&
          candidate &&
          saved.digest !== candidate.digest
        ),
        availableVersion: candidate?.manifest.version,
        availableReleaseNotes: candidate?.manifest.releaseNotes,
        availableAuthor: candidate?.manifest.author,
        availableSource: candidate?.manifest.source,
        rollbackVersion,
        rollbackError,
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
  const serialize = (operation) => {
    const next = queue.then(async () => {
      if (closed) throw Error("Modframe is shutting down.");
      return operation();
    });
    queue = next.catch(() => {});
    return next;
  };
  const mutate = (operation) =>
    serialize(async () => {
      await operation();
      return snapshot();
    });
  function commit(id, value) {
    const next = { schema: 1, mods: { ...state.mods, [id]: value } };
    writeJson(stateFile, next);
    state = next;
  }
  async function replacePackage(id, pkg) {
    const previous = state.mods[id];
    const updating = previous?.installed && previous.digest !== pkg.digest;
    if (updating && missing(pkg.manifest)) throw Error(missing(pkg.manifest));
    const settings = {
      ...previous?.settings,
      ...settingsFor(pkg.manifest, previous?.settings),
    };
    publishPackage(childPath(packageRoot, id), pkg.digest, pkg);
    // Stop only this mod, and only after validation and the verified copy succeed.
    await stop(id);
    const next = {
      installed: true,
      enabled: previous?.installed ? previous.enabled : true,
      digest: pkg.digest,
      settings,
      rollbackDigest: updating
        ? previous.digest
        : previous?.installed
          ? previous.rollbackDigest
          : undefined,
      pendingUpdate: updating
        ? { digest: previous.digest, rollbackDigest: previous.rollbackDigest }
        : undefined,
    };
    try {
      commit(id, next);
      if (next.enabled) await start(id);
      if (updating && next.enabled && instances.get(id)?.status !== "active")
        throw Error(
          instances.get(id)?.error || "The updated mod did not activate.",
        );
      if (updating) commit(id, { ...next, pendingUpdate: undefined });
    } catch (error) {
      if (!previous?.installed) throw error;
      const cleanupFailed = instances.get(id)?.cleanupFailed;
      await stop(id);
      commit(id, { ...previous, settings });
      if (previous.enabled && !cleanupFailed) await start(id);
      const recovered =
        !previous.enabled || instances.get(id)?.status === "active";
      if (!recovered && !instances.has(id))
        instances.set(id, {
          status: "error",
          error:
            "Previous package selected. Cleanup failed; quit and reopen ChatGPT before retrying.",
        });
      throw Error(
        `${message(error)} ${recovered ? "Previous package restored." : "Previous package selected but could not activate. Check this mod's status."}`,
      );
    }
  }
  return {
    snapshot,
    beginImport: (files) => serialize(() => transfer.begin(files)),
    writeImport: (chunk) => serialize(() => transfer.write(chunk)),
    cancelImport: (token) => serialize(() => transfer.cancel(token)),
    finishImport: (token) =>
      serialize(() => {
        const imported = importPreparedPackage(
          transfer.finish(token),
          dataRoot,
        );
        catalog = discover(library);
        return { ...snapshot(), importedId: imported.id };
      }),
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
        await replacePackage(id, pkg);
      }),
    rollback: (id) =>
      mutate(async () => {
        modId(id);
        const saved = state.mods[id];
        if (!saved?.installed || !saved.rollbackDigest)
          throw Error("No previous package is available.");
        await replacePackage(id, verifiedPackage(id, saved.rollbackDigest));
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
          settings: {
            ...state.mods[id].settings,
            ...settingsChange(pkg.manifest, values),
          },
        });
        await stop(id);
        if (state.mods[id].enabled) await start(id);
      }),
    uninstall: (id) =>
      mutate(async () => {
        modId(id);
        if (!state.mods[id]?.installed)
          throw Error("This mod is not installed.");
        await stop(id);
        commit(id, {
          installed: false,
          enabled: false,
          settings: state.mods[id].settings,
        });
        rmSync(childPath(packageRoot, id), { recursive: true, force: true });
      }),
    close: async () => {
      await queue;
      if (closed) return;
      closed = true;
      transfer.clear();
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
