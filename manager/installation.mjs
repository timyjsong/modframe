import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, realpathSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { readJson, writeJson, childPath } from "./files.mjs";

export function bindInstallation(
  dataRoot,
  installRoot = process.env.MOD_MANAGER_INSTALL,
) {
  if (!installRoot) return null;
  const root = realpathSync(installRoot);
  const file = childPath(root, "install.json");
  const receipt = readJson(file);
  if (
    receipt.schema !== 1 ||
    receipt.owner !== "mod-manager" ||
    receipt.pluginId !== "mod-manager@desktop-mods" ||
    path.resolve(receipt.installRoot) !== root ||
    path.resolve(receipt.codexHome, "mod-manager") !== root ||
    path.dirname(path.resolve(dataRoot)) !==
      path.resolve(receipt.codexHome, "plugins/data/agent-plugins")
  ) {
    throw Error(
      "Invalid installation receipt. Run the installer to repair Mod Manager.",
    );
  }
  if (existsSync(childPath(root, "uninstall-request.json"))) {
    throw Error(
      "Mod Manager removal is pending. Use Uninstall.ps1 to finish removal.",
    );
  }
  const changed = receipt.dataRoot !== dataRoot;
  receipt.dataRoot = dataRoot;
  // Ownership must be recorded even when corrupt mod state prevents activation,
  // so the recovery uninstaller can still remove this installation's data.
  writeJson(childPath(dataRoot, "mod-manager-installation.json"), {
    installationId: receipt.id,
  });
  // A routine backend startup must not overwrite activation metadata that an
  // installer may be updating in the same receipt.
  if (changed) writeJson(file, receipt);
  return receipt;
}

export async function requestRemoval(receipt, manager) {
  if (!receipt)
    throw Error(
      "Use the Windows installer before removing Mod Manager from this page.",
    );
  const root = receipt.installRoot;
  const temporary = mkdtempSync(path.join(tmpdir(), "mod-manager-uninstall-"));
  for (const name of [
    "Common.ps1",
    "Cleanup.ps1",
    "Start-Cleanup.ps1",
    "Activation.ps1",
  ]) {
    copyFileSync(childPath(root, "windows", name), childPath(temporary, name));
  }
  const requestId = randomUUID();
  writeJson(childPath(root, "uninstall-request.json"), {
    requestId,
    requestedAt: new Date().toISOString(),
  });
  writeJson(childPath(root, "uninstall-status.json"), {
    requestId,
    status: "starting",
  });
  await manager.close();
  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-WindowStyle",
      "Hidden",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      childPath(temporary, "Start-Cleanup.ps1"),
      "-ReceiptPath",
      childPath(root, "install.json"),
      "-WaitPid",
      String(process.pid),
    ],
    { cwd: temporary, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  let startupError = "";
  child.stdout.resume();
  child.stderr.on("data", (bytes) => {
    startupError = (startupError + bytes.toString()).slice(-2000);
  });
  await new Promise((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  child.unref();
  const statusFile = childPath(root, "uninstall-status.json");
  for (let attempt = 0; attempt < 100; attempt++) {
    let status;
    try {
      status = readJson(statusFile, null);
    } catch {
      /* A status write can be in progress. */
    }
    if (
      status?.requestId === requestId &&
      status.status === "waiting-for-backend"
    ) {
      child.stdout.unref();
      child.stderr.unref();
      return { removalRequested: true };
    }
    if (status?.requestId === requestId && status.status === "failed")
      throw Error(status.message);
    if (child.exitCode !== null && child.exitCode !== 0)
      throw Error("Removal process failed to start: " + startupError.trim());
    await delay(100);
  }
  throw Error(
    "The removal process did not start. Quit ChatGPT and use Uninstall.ps1 to finish removal.",
  );
}
