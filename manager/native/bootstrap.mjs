import fs from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { app, webContents } from "electron";
import { installRendererHost } from "../native-renderer.mjs";
import { installManagerPage } from "../native-page.mjs";
import { readActivationPolicy } from "../activation-policy.mjs";

const key = Symbol.for("mod-manager.native.attach");
async function start() {
  const { receipt } = await readActivationPolicy(__dirname);
  const expected = receipt.codexHome;
  const dataRoot = receipt.dataRoot;
  if (
    !dataRoot ||
    !path.resolve(dataRoot).startsWith(path.resolve(expected) + path.sep)
  )
    throw Error("The installation data directory is unavailable.");
  await app.whenReady();
  let contents;
  for (let attempt = 0; attempt < 150; attempt++) {
    const candidates = webContents.getAllWebContents().filter((candidate) => {
      if (candidate.isDestroyed()) return false;
      const url = new URL(candidate.getURL() || "about:blank");
      return (
        url.protocol === "app:" &&
        url.host === "-" &&
        url.pathname === "/index.html" &&
        !/avatar-overlay|detached-window/.test(url.search)
      );
    });
    for (const candidate of candidates) {
      const hasRail = await candidate
        .executeJavaScript(
          "!!document.querySelector('[data-app-navigation-rail]')",
        )
        .catch(() => false);
      if (hasRail) {
        contents = candidate;
        break;
      }
    }
    if (contents) break;
    await delay(100);
  }
  if (!contents) throw Error("The primary app document is unavailable.");
  await contents.executeJavaScript(`(${installRendererHost.toString()})()`);
  // A shell compatibility failure must not prevent the backend or mods loading.
  await contents
    .executeJavaScript(`(${installManagerPage.toString()})()`)
    .catch(() => {});
  const descriptor = {
    schema: 1,
    pid: process.pid,
    endpoint: `\\\\.\\pipe\\mod-manager-${randomUUID()}`,
    token: randomBytes(32).toString("hex"),
  };
  const record = path.join(dataRoot, `native-host-${process.pid}.json`);
  const statusFile = path.join(
    dataRoot,
    `native-ui-status-${process.pid}.json`,
  );
  const instances = new Map(),
    connections = new Set();
  let supervisor,
    server,
    stopped = false;
  const events = [];
  const report = (event) => {
    if (event) events.push({ event, at: Date.now() });
    return fs
      .writeFile(
        statusFile,
        JSON.stringify({
          pid: process.pid,
          connected: !!supervisor && !stopped,
          activeMods: [...instances.keys()],
          events: events.slice(-16),
        }),
      )
      .catch(() => {});
  };
  const invoke = (operation, ...args) =>
    contents.executeJavaScript(
      `window[Symbol.for('mod-manager.native.ui')].${operation}(...${JSON.stringify(args)})`,
    );
  const savedFile = (id) => path.join(dataRoot, "data", `${id}.ui.json`);
  async function readSaved(id) {
    try {
      return JSON.parse(await fs.readFile(savedFile(id), "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }
  async function flush(instance) {
    const pending = await invoke("pending", instance.id);
    if (!pending) return;
    const file = savedFile(instance.id),
      temporary = file + "." + randomUUID() + ".tmp";
    try {
      await fs.writeFile(temporary, JSON.stringify(pending.state), {
        flag: "wx",
        mode: 0o600,
      });
      await fs.rename(temporary, file);
    } finally {
      await fs.rm(temporary, { force: true });
    }
    await invoke("acknowledge", instance.id, pending.revision);
  }
  async function release(instance) {
    if (!instance || instances.get(instance.id) !== instance) return;
    instances.delete(instance.id);
    try {
      await invoke("stopUpdates", instance.id);
      await instance.pending;
      await flush(instance);
    } finally {
      if (!contents.isDestroyed()) await invoke("dispose", instance.id);
      await report();
    }
  }
  const timer = setInterval(() => {
    for (const instance of instances.values()) {
      if (instance.pending) continue;
      instance.pending = flush(instance)
        .catch(() => instance.socket.destroy())
        .finally(() => {
          instance.pending = null;
        });
    }
  }, 250);
  const deadline = setTimeout(() => {
    if (!supervisor) void stop("manager-timeout");
  }, 20000);
  async function stop(reason) {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    clearTimeout(deadline);
    server?.close();
    for (const socket of connections)
      if (socket !== supervisor) socket.destroy();
    await Promise.allSettled([...instances.values()].map(release));
    if (!contents.isDestroyed())
      await contents
        .executeJavaScript(
          "window[Symbol.for('mod-manager.native.page')]?.dispose()",
        )
        .catch(() => {});
    await fs.rm(record, { force: true }).catch(() => {});
    await report(reason || "stopped");
    supervisor?.destroy();
    globalThis[key] = undefined;
  }
  server = net.createServer({ allowHalfOpen: true }, (socket) => {
    connections.add(socket);
    socket.setEncoding("utf8");
    socket.setTimeout(5000, () => socket.destroy());
    let buffer = "",
      registration = Promise.resolve(),
      instance,
      releasing;
    const cleanup = () =>
      (releasing ??= registration
        .catch(() => {})
        .then(async () => {
          if (socket === supervisor) await stop("manager-disconnected");
          else await release(instance);
        })
        .catch(() => {}));
    const receive = (chunk) => {
      buffer += chunk;
      if (buffer.length > 65536) return socket.destroy();
      const end = buffer.indexOf("\n");
      if (end < 0) return;
      socket.off("data", receive);
      registration = (async () => {
        const request = JSON.parse(buffer.slice(0, end));
        if (request.token !== descriptor.token || stopped)
          throw Error("Native UI is unavailable.");
        if (request.role === "manager") {
          if (supervisor) throw Error("A manager already owns this host.");
          supervisor = socket;
          clearTimeout(deadline);
        } else {
          if (
            !supervisor ||
            request.role !== "mod" ||
            !/^[a-z][a-z0-9-]*$/.test(request.id)
          )
            throw Error("Invalid UI owner.");
          if (instances.has(request.id))
            throw Error("This mod already owns native UI.");
          const relative = path.relative(
            path.join(dataRoot, "packages", request.id),
            request.entry,
          );
          if (!/^[a-f0-9]{64}[\\/][a-z0-9][a-z0-9.-]*\.js$/.test(relative))
            throw Error("Expected an installed renderer bundle.");
          const source = await fs.readFile(request.entry, "utf8");
          if (source.length > 2 * 1024 * 1024)
            throw Error("Renderer bundle is too large.");
          await fs.mkdir(path.join(dataRoot, "data"), { recursive: true });
          instance = { id: request.id, socket, pending: null };
          instances.set(instance.id, instance);
          await contents.executeJavaScript(`(async () => {
            const mod = (() => { ${source}\n; return ModManagerRenderer; })();
            return window[Symbol.for('mod-manager.native.ui')].mount(
              ${JSON.stringify(instance.id)}, mod.activate,
              ${JSON.stringify(request.settings)}, ${JSON.stringify(await readSaved(instance.id))}
            );
          })()`);
        }
        socket.setTimeout(0);
        await report(
          request.role === "manager" ? "manager-connected" : "mod-mounted",
        );
        socket.write('{"ok":true}\n');
      })().catch((error) =>
        socket.end(JSON.stringify({ ok: false, error: error.message }) + "\n"),
      );
    };
    socket.on("data", receive);
    socket.on("error", () => {});
    socket.once("end", () => {
      void cleanup().finally(() => socket.end());
    });
    socket.once("close", () => {
      connections.delete(socket);
      void cleanup();
    });
  });
  server.on("error", () => {
    void stop("pipe-error");
  });
  contents.once("destroyed", () => {
    void stop("document-destroyed");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(descriptor.endpoint, resolve);
  });
  await fs.writeFile(record + ".tmp", JSON.stringify(descriptor), {
    mode: 0o600,
  });
  await fs.rename(record + ".tmp", record);
  await report("listening");
  const service = spawn(
    receipt.nodePath,
    [path.join(path.dirname(receipt.nodePath), "../dist/service.cjs")],
    {
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        MOD_MANAGER_DATA: dataRoot,
        MOD_MANAGER_NATIVE_HOST: JSON.stringify(descriptor),
      },
    },
  );
  service.once("error", () => {
    void stop("runtime-start-failed");
  });
  service.once("exit", () => {
    void stop("runtime-exited");
  });
  return stop;
}
export function attach() {
  if (!globalThis[key]) {
    globalThis[key] = start().catch(() => {
      globalThis[key] = undefined;
    });
  }
}
