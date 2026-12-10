import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectPluginHost } from "./test-support/plugin-host.mjs";

const run = promisify(execFile);
const home = path.join(
  process.env.LOCALAPPDATA,
  "CodexDesktopMods/Development/codex",
);
const receipt = JSON.parse(
  await readFile(path.join(home, "mod-manager/install.json"), "utf8"),
);
assert.equal(path.resolve(receipt.codexHome), home);
const stateFile = path.join(receipt.dataRoot, "state.json");
const original = await readFile(stateFile);
assert.ok(
  Object.keys(JSON.parse(original).mods).every((id) =>
    ["pulse", "activation-counter"].includes(id),
  ),
  "Use only the synthetic development fixtures for this destructive-state test.",
);
await run(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    "$p=Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development/chromium'; if(@(Get-CimInstance Win32_Process -Filter \"Name='ChatGPT.exe'\" | Where-Object {$_.CommandLine -and $_.CommandLine.Contains($p)}).Count){throw 'Development profile is busy.'}",
  ],
  { windowsHide: true },
);
try {
  await writeFile(stateFile, "{deliberately-invalid-development-state");
  const { stdout: cli } = await run(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      "Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation 'app/resources/codex.exe'",
    ],
    { windowsHide: true },
  );
  const status = await inspectPluginHost(cli.trim(), home);
  assert.ok(
    !status?.serverInfo,
    "Broken manager state must prevent manager initialization.",
  );
  const result = await run(
    process.execPath,
    [
      fileURLToPath(new URL("./native-test.mjs", import.meta.url)),
      "--expect-plugin-failure",
    ],
    { windowsHide: true, timeout: 90000 },
  );
  console.log(result.stdout.trim());
} finally {
  await writeFile(stateFile, original);
}
