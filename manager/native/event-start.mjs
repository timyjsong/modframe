import fs from "node:fs/promises";
import path from "node:path";
import { attachNativeHost } from "../native-host.mjs";
import { readActivationPolicy } from "../activation-policy.mjs";

// Windows starts this only for a package activation; it never waits for an app.
async function main() {
  const appPid = Number(process.argv[2]);
  if (!Number.isSafeInteger(appPid) || appPid <= 0)
    throw Error("Invalid activation PID.");
  const { receipt } = await readActivationPolicy(
    path.resolve(__dirname, "../native"),
  );
  const started = Date.now();
  try {
    const runtime = await attachNativeHost(__dirname, receipt.dataRoot, appPid);
    if (!runtime) throw Error("The development native adapter is unavailable.");
    const snapshot = await runtime.snapshot();
    runtime.disconnect();
    await fs.writeFile(
      path.join(receipt.dataRoot, `activation-${appPid}.json`),
      JSON.stringify({
        pid: appPid,
        active: snapshot.capabilities.includes("app.ui"),
        elapsedMs: Date.now() - started,
        completedAt: new Date().toISOString(),
      }),
    );
  } catch (error) {
    await fs.writeFile(
      path.join(receipt.dataRoot, `activation-${appPid}.json`),
      JSON.stringify({
        pid: appPid,
        active: false,
        error: error.message,
        elapsedMs: Date.now() - started,
        timedOut: !!error.killed,
      }),
    );
    process.exitCode = 1;
  }
}
main().catch(() => {
  process.exitCode = 1;
});
