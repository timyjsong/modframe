import { Worker } from "node:worker_threads";
import { validWorkerMessage } from "./worker-messages.mjs";
import {
  WORKER_STARTUP_TIMEOUT_MS,
  NATIVE_UI_TIMEOUT_MS,
} from "./timeouts.mjs";

export function runMod({
  workerUrl,
  timeoutMs,
  workerStartupTimeoutMs = WORKER_STARTUP_TIMEOUT_MS,
  onFailure,
  onProgress = () => {},
  ...workerData
}) {
  const started = performance.now();
  const phases = {};
  const progress = (phase) => {
    phases[phase] ??= Math.round(performance.now() - started);
    onProgress({ phase, timings: { ...phases } });
  };
  progress("worker-start");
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
    exited = false,
    workerReady = false,
    activated = false;
  const ready = new Promise((resolve, reject) => {
    resolveActivation = resolve;
    rejectActivation = reject;
  });
  let timer = setTimeout(
    () => fail(Error("Mod worker startup timed out.")),
    workerStartupTimeoutMs,
  );
  function fail(error) {
    if (failed || stopping) return;
    failed = true;
    progress("failed");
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
    if (!validWorkerMessage(message)) {
      fail(Error("Mod worker sent an invalid protocol message."));
      stopResult?.({ error: "Invalid worker protocol message." });
      // End only this worker, even if malformed input arrives during cleanup.
      void worker.terminate().catch(() => {});
      return;
    }
    if (message.type === "stopped") {
      stopResult?.(message);
      return;
    }
    if (failed || stopping || exited) return;
    if (message.type === "ready" && !workerReady) {
      workerReady = true;
      progress("worker-ready");
      clearTimeout(timer);
      // Native mounting has a separate bounded request. The outer activation
      // deadline must allow it to finish as well as the mod's own work.
      const nativeAllowance = workerData.capabilities?.["app.ui"]
        ? NATIVE_UI_TIMEOUT_MS
        : 0;
      timer = setTimeout(
        () => fail(Error("Mod activation timed out.")),
        timeoutMs + nativeAllowance,
      );
      worker.postMessage({ type: "activate" });
    } else if (message.type === "phase" && workerReady && !activated) {
      progress(message.phase);
    } else if (message.type === "active" && workerReady && !activated) {
      activated = true;
      progress("active");
      clearTimeout(timer);
      resolveActivation();
    } else if (message.type === "failed")
      fail(Error(message.error.slice(0, 2000)));
  });
  return {
    ready,
    stop() {
      if (stopPromise) return stopPromise;
      if (exited) return Promise.resolve();
      stopping = true;
      clearTimeout(timer);
      if (!activated && !failed)
        rejectActivation(Error("Mod activation canceled."));
      stopPromise = (async () => {
        // No mod has executed before the readiness handshake, so there are no
        // mod resources to unwind. Do not let a late bootstrap start code.
        if (!workerReady) {
          await worker.terminate();
          return;
        }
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
            throw Error("Mod cleanup failed: " + response.error.slice(0, 2000));
        } finally {
          clearTimeout(deadline);
          await worker.terminate();
        }
      })();
      return stopPromise;
    },
  };
}
