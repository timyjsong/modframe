import fs from "node:fs/promises";
import path from "node:path";
import { attachNativeHost } from "../../manager/native-host.mjs";

// Invoked only by the disposable Windows event-task qualification test.
async function main() {
  const appPid = Number(process.argv[2]);
  const home = path.join(
    process.env.LOCALAPPDATA,
    "CodexDesktopMods/Development/codex",
  );
  if (!Number.isSafeInteger(appPid) || appPid <= 0)
    throw Error("Invalid activation PID.");
  const receipt = JSON.parse(
    await fs.readFile(path.join(home, "mod-manager/install.json"), "utf8"),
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
