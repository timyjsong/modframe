import { parentPort, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { Console } from "node:console";
import { readJson, writeJson } from "./files.mjs";
import path from "node:path";
import { connectNativeUi } from "./native-ui-client.mjs";

// A mod gets its own event loop. Its exceptions and process.exit cannot take
// down the manager. This is fault isolation, not a permissions sandbox.
globalThis.console = new Console({
  stdout: process.stderr,
  stderr: process.stderr,
});
const scope = new AbortController();
const cleanups = [];
let stopping = false,
  started = false;
const detail = (error) =>
  error instanceof Error ? error.message : String(error);
const onCleanup = (cleanup) => {
  if (typeof cleanup !== "function") throw Error("Cleanup must be a function.");
  if (scope.signal.aborted)
    Promise.resolve()
      .then(cleanup)
      .catch(() => {});
  else cleanups.push(cleanup);
};
async function stop() {
  if (stopping) return;
  stopping = true;
  scope.abort();
  const errors = [];
  for (const cleanup of cleanups.splice(0).reverse()) {
    try {
      await cleanup();
    } catch (error) {
      errors.push(detail(error));
    }
  }
  parentPort.postMessage({ type: "stopped", error: errors.join(" ") });
}
parentPort.on("message", (message) => {
  if (message.type === "stop") void stop();
  else if (message.type === "activate" && !started && !stopping) {
    started = true;
    void activate();
  }
});
const active = () => {
  if (scope.signal.aborted) throw Error("This mod has stopped.");
};
const phase = (value) =>
  parentPort.postMessage({ type: "phase", phase: value });
// Wait for the supervisor to arm the execution deadline before importing mod
// code. A timeout during bootstrap can then terminate us without late effects.
parentPort.postMessage({ type: "ready" });
async function activate() {
  try {
    const capabilities = { ...workerData.capabilities };
    if (capabilities["app.ui"]) {
      const descriptor = capabilities["app.ui"];
      capabilities["app.ui"] = Object.freeze({
        async mount(entry, settings = workerData.settings) {
          active();
          if (
            typeof entry !== "string" ||
            !/^[a-z0-9][a-z0-9.-]*\.js$/.test(entry)
          )
            throw Error("A bundled renderer filename is required.");
          phase("native-ui-start");
          const dispose = await connectNativeUi(
            descriptor,
            {
              role: "mod",
              id: workerData.modId,
              entry: path.join(path.dirname(workerData.entry), entry),
              settings,
            },
            (error) =>
              parentPort.postMessage({ type: "failed", error: detail(error) }),
          );
          phase("native-ui-ready");
          onCleanup(dispose);
          active();
        },
      });
    }
    phase("mod-import");
    const loaded = await import(pathToFileURL(workerData.entry).href);
    active();
    if (typeof loaded.activate !== "function")
      throw Error("The mod must export activate(context).");
    phase("mod-activate");
    const cleanup = await loaded.activate(
      Object.freeze({
        settings: Object.freeze(workerData.settings),
        capabilities: Object.freeze(capabilities),
        signal: scope.signal,
        onCleanup,
        storage: Object.freeze({
          read: () => {
            active();
            return readJson(workerData.dataFile, null);
          },
          write: (value) => {
            active();
            writeJson(workerData.dataFile, value);
          },
        }),
      }),
    );
    if (cleanup !== undefined) onCleanup(cleanup);
    active();
    parentPort.postMessage({ type: "active" });
  } catch (error) {
    parentPort.postMessage({ type: "failed", error: detail(error) });
  }
}
