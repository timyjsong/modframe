import { Worker } from "node:worker_threads";

export function runMod({ workerUrl, timeoutMs, onFailure, ...workerData }) {
  const worker = new Worker(workerUrl, {
    workerData,
    stdout: true,
    stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 4 },
  });
  // Never allow mod output onto the MCP protocol stream.
  worker.stdout.resume();
  worker.stderr.resume();
  let rejectActivation,
    resolveActivation,
    stopResult,
    stopPromise,
    stopping = false,
    failed = false,
    exited = false;
  const ready = new Promise((resolve, reject) => {
    resolveActivation = resolve;
    rejectActivation = reject;
  });
  const timer = setTimeout(
    () => fail(Error("Mod activation timed out.")),
    timeoutMs,
  );
  function fail(error) {
    if (failed || stopping) return;
    failed = true;
    clearTimeout(timer);
    rejectActivation(error);
    onFailure(error);
  }
  worker.on("error", fail);
  worker.on("exit", (code) => {
    exited = true;
    if (!stopping) fail(Error(`Mod worker exited unexpectedly (${code}).`));
    stopResult?.({ error: "" });
  });
  worker.on("message", (message) => {
    if (message.type === "active") {
      clearTimeout(timer);
      resolveActivation();
    } else if (message.type === "failed") fail(Error(message.error));
    else if (message.type === "stopped") stopResult?.(message);
  });
  return {
    ready,
    stop() {
      if (stopPromise) return stopPromise;
      if (exited) return Promise.resolve();
      stopping = true;
      clearTimeout(timer);
      stopPromise = (async () => {
        let deadline;
        try {
          const response = await Promise.race([
            new Promise((resolve) => {
              stopResult = resolve;
              worker.postMessage({ type: "stop" });
            }),
            new Promise((resolve) => {
              deadline = setTimeout(
                () => resolve({ error: "Cleanup timed out." }),
                timeoutMs,
              );
            }),
          ]);
          if (response.error)
            throw Error("Mod cleanup failed: " + response.error);
        } finally {
          clearTimeout(deadline);
          await worker.terminate();
        }
      })();
      return stopPromise;
    },
  };
}
