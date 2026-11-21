import { parentPort, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { Console } from "node:console";
import { readJson, writeJson } from "./files.mjs";

// A mod gets its own event loop. Its exceptions and process.exit cannot take
// down the manager. This is fault isolation, not a permissions sandbox.
globalThis.console = new Console({
  stdout: process.stderr,
  stderr: process.stderr,
});
const scope = new AbortController();
const cleanups = [];
let stopping = false;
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
});
const active = () => {
  if (scope.signal.aborted) throw Error("This mod has stopped.");
};
try {
  const loaded = await import(pathToFileURL(workerData.entry).href);
  active();
  if (typeof loaded.activate !== "function")
    throw Error("The mod must export activate(context).");
  const cleanup = await loaded.activate(
    Object.freeze({
      settings: Object.freeze(workerData.settings),
      capabilities: Object.freeze(workerData.capabilities),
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
