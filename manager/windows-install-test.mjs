import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdtemp,
  mkdir,
  readFile,
  stat,
  rm,
  symlink,
  writeFile,
  readdir,
  cp,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { importPackage } from "./cli.mjs";
import { writeJson } from "./files.mjs";
import { inspectPluginHost } from "./test-support/plugin-host.mjs";
import { verifyNodeRuntime } from "../scripts/node-runtime.mjs";
import nodeRuntime from "./windows/node-runtime.json" with { type: "json" };

if (process.platform !== "win32")
  throw Error("This check requires an installed ChatGPT Windows app.");
const repo = fileURLToPath(new URL("../", import.meta.url));
const run = promisify(execFile);
const work = path.join(repo, "work");
await mkdir(work, { recursive: true });
const home = await mkdtemp(path.join(work, "installer test "));
const env = { ...process.env, CODEX_HOME: home, MOD_MANAGER_TEST_REPO: repo };
const ps = (args) =>
  run(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args],
    { windowsHide: true, env },
  );
const exists = async (file) => !!(await stat(file).catch(() => null));
const nativeBuild = await exists(
  path.join(repo, "dist/mod-manager/plugins/mod-manager/native/adapter.dll"),
);
const installArgs = [
  "-File",
  path.join(repo, "Install.ps1"),
  "-CodexHome",
  home,
  ...(nativeBuild ? ["-DevelopmentProfile", path.join(home, "chromium")] : []),
];
const activationStatus = async (id) => {
  const result = await ps([
    "-Command",
    `$scheduler=New-Object -ComObject 'Schedule.Service'; $scheduler.Connect(); @($scheduler.GetFolder('\\').GetTasks(1) | Where-Object Name -EQ 'ModManager-Activation-${id.replaceAll("-", "")}').Count`,
  ]);
  return Number(result.stdout.trim());
};
let client, transport;
try {
  // A second, unrelated plugin must survive complete manager removal.
  const other = path.join(home, "other-source");
  writeJson(path.join(other, ".agents/plugins/marketplace.json"), {
    name: "unrelated-test",
    plugins: [
      {
        name: "unrelated",
        source: { source: "local", path: "./plugins/unrelated" },
        policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
      },
    ],
  });
  writeJson(path.join(other, "plugins/unrelated/plugin.json"), {
    $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
    name: "unrelated",
    version: "1.0.0",
    description: "Synthetic unrelated plugin.",
  });
  await ps([
    "-Command",
    "$ErrorActionPreference='Stop'; $cli=Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation 'app/resources/codex.exe'; & $cli plugin marketplace add (Join-Path $env:CODEX_HOME 'other-source'); if($LASTEXITCODE){exit $LASTEXITCODE}; & $cli plugin add unrelated@unrelated-test; exit $LASTEXITCODE",
  ]);
  await ps(installArgs);
  const located = await ps([
    "-Command",
    "Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation 'app/resources/codex.exe'",
  ]);
  const native = await inspectPluginHost(located.stdout.trim(), home);
  assert.ok(
    native?.serverInfo?.version,
    "The native loader must initialize the installed plugin.",
  );
  assert.equal(native.toolsError, null);
  const root = path.join(home, "mod-manager");
  const receipt = JSON.parse(
    await readFile(path.join(root, "install.json"), "utf8"),
  );
  assert.equal(await activationStatus(receipt.id), nativeBuild ? 1 : 0);
  const plugin = path.join(
    home,
    "plugins/cache/desktop-mods/mod-manager",
    receipt.version,
  );
  const data = receipt.dataRoot;
  await verifyNodeRuntime(path.join(plugin, "runtime"));
  const identity = await run(
    receipt.nodePath,
    ["-p", "process.versions.node"],
    { windowsHide: true },
  );
  assert.equal(identity.stdout.trim(), nodeRuntime.version);
  assert.equal(
    await readFile(path.join(plugin, "LICENSE"), "utf8"),
    await readFile(path.join(repo, "LICENSE"), "utf8"),
  );
  assert.ok(
    (await readFile(path.join(plugin, "runtime/LICENSE"), "utf8")).trim(),
    "The bundled runtime must retain its complete license.",
  );
  assert.ok(
    (
      await readFile(path.join(plugin, "THIRD-PARTY-NOTICES.txt"), "utf8")
    ).includes("@modelcontextprotocol/sdk"),
  );
  assert.equal(
    typeof data,
    "string",
    "The native plugin loader must supply its data directory.",
  );
  await writeFile(
    path.join(data, "rollback-sentinel.json"),
    '{"current":true}',
  );
  await ps(installArgs);
  const backups = await readdir(path.join(root, "backups"));
  const snapshot = path.join(root, "backups", backups.sort().at(-1));
  await ps([
    "-File",
    path.join(repo, "Restore.ps1"),
    "-CodexHome",
    home,
    "-Snapshot",
    snapshot,
    "-Apply",
  ]);
  assert.equal(
    await readFile(path.join(data, "rollback-sentinel.json"), "utf8"),
    '{"current":true}',
  );
  assert.equal(await activationStatus(receipt.id), nativeBuild ? 1 : 0);
  // Older checkpoints did not include a runtime manifest. Their Node copy must
  // not execute: rollback uses the recovery release's verified runtime instead.
  const legacySnapshot = path.join(root, "backups", "synthetic-legacy");
  await cp(snapshot, legacySnapshot, { recursive: true });
  const legacyMetadata = JSON.parse(
    await readFile(path.join(legacySnapshot, "plugin.json"), "utf8"),
  );
  legacyMetadata.version = "0.18.0";
  await writeFile(
    path.join(legacySnapshot, "plugin.json"),
    JSON.stringify(legacyMetadata),
  );
  await rm(path.join(legacySnapshot, "runtime/runtime.json"));
  await writeFile(
    path.join(legacySnapshot, "runtime/node.exe"),
    "Synthetic historical runtime placeholder; must never execute.",
  );
  const legacyManifest = JSON.parse(
    await readFile(path.join(legacySnapshot, "snapshot.json"), "utf8"),
  );
  legacyManifest.version = legacyMetadata.version;
  legacyManifest.files = legacyManifest.files.filter(
    (file) => file.path.replaceAll("\\", "/") !== "runtime/runtime.json",
  );
  for (const file of legacyManifest.files)
    file.sha256 = createHash("sha256")
      .update(await readFile(path.join(legacySnapshot, file.path)))
      .digest("hex");
  await writeFile(
    path.join(legacySnapshot, "snapshot.json"),
    JSON.stringify(legacyManifest),
  );
  const restoreArgs = [
    "-File",
    path.join(repo, "Restore.ps1"),
    "-CodexHome",
    home,
    "-Snapshot",
    legacySnapshot,
  ];
  const dryRun = await ps(restoreArgs);
  assert.match(
    dryRun.stdout,
    /Verified rollback to 0\.18\.0 using this release's verified Node/,
  );
  assert.equal(
    JSON.parse(await readFile(path.join(root, "install.json"), "utf8")).version,
    receipt.version,
  );
  await ps([...restoreArgs, "-Apply"]);
  const restored = JSON.parse(
    await readFile(path.join(root, "install.json"), "utf8"),
  );
  assert.equal(restored.version, "0.18.0");
  await verifyNodeRuntime(path.dirname(restored.nodePath));
  assert.equal(
    await readFile(path.join(data, "rollback-sentinel.json"), "utf8"),
    '{"current":true}',
  );
  await ps(installArgs);
  for (const id of ["pulse", "activation-counter"])
    importPackage(path.join(repo, "manager/fixtures", id), data);
  client = new Client({ name: "installer-test", version: "1" });
  transport = new StdioClientTransport({
    command: receipt.nodePath,
    args: [path.join(plugin, "dist/server.cjs")],
    cwd: plugin,
    env: { ...env, MOD_MANAGER_INSTALL: root, MOD_MANAGER_DATA: data },
    stderr: "pipe",
  });
  await client.connect(transport);
  for (const id of ["pulse", "activation-counter"]) {
    const result = await client.callTool({
      name: "install_mod",
      arguments: { id },
    });
    assert.equal(result.isError, undefined);
  }
  const beforeDoctor = await readFile(
    path.join(data, "data/activation-counter.json"),
    "utf8",
  );
  const diagnosis = await ps([
    "-File",
    path.join(repo, "Doctor.ps1"),
    "-CodexHome",
    home,
  ]);
  assert.equal(JSON.parse(diagnosis.stdout).runtime.mods.length, 2);
  assert.equal(JSON.parse(diagnosis.stdout).node.verified, true);
  assert.equal(JSON.parse(diagnosis.stdout).node.version, nodeRuntime.version);
  const runtimeLicense = path.join(plugin, "runtime/LICENSE");
  const licenseBytes = await readFile(runtimeLicense);
  try {
    await writeFile(runtimeLicense, "Synthetic integrity failure.");
    const damaged = await ps([
      "-File",
      path.join(repo, "Doctor.ps1"),
      "-CodexHome",
      home,
    ]);
    const report = JSON.parse(damaged.stdout);
    assert.equal(report.node.verified, false);
    assert.equal(
      report.runtime,
      undefined,
      "Doctor must not execute an unverified runtime.",
    );
    assert.match(report.issue, /unverified/);
  } finally {
    await writeFile(runtimeLicense, licenseBytes);
  }
  if (nativeBuild)
    assert.ok(await exists(path.join(data, "library/rail-pins/mod.json")));
  assert.equal(JSON.parse(diagnosis.stdout).activation.registered, nativeBuild);
  assert.equal(
    await readFile(path.join(data, "data/activation-counter.json"), "utf8"),
    beforeDoctor,
  );
  const unrelatedData = path.join(home, "unrelated-data");
  await mkdir(unrelatedData);
  await writeFile(
    path.join(unrelatedData, "keep.txt"),
    "unrelated fixture data",
  );
  await symlink(unrelatedData, path.join(data, "nested-junction"), "junction");
  const response = await client.callTool({
    name: "uninstall_manager",
    arguments: { confirmRemoval: true },
  });
  assert.notEqual(response.isError, true, JSON.stringify(response));
  assert.equal(response.structuredContent.removalRequested, true);
  for (let attempt = 0; attempt < 200 && (await exists(root)); attempt++) {
    const status = path.join(root, "uninstall-status.json");
    if (await exists(status)) {
      const report = JSON.parse(
        (await readFile(status, "utf8")).replace(/^\uFEFF/, ""),
      );
      if (report.status === "failed") throw Error(report.message);
    }
    await delay(100);
  }
  assert.equal(
    await exists(root),
    false,
    "The manager installation must be removed.",
  );
  assert.equal(
    await exists(data),
    false,
    "Mod data must be removed only after confirmation.",
  );
  assert.equal(
    await exists(plugin),
    false,
    "The native plugin cache must be removed.",
  );
  assert.equal(
    await activationStatus(receipt.id),
    0,
    "Uninstall left a launch registration.",
  );
  assert.equal(
    await readFile(path.join(unrelatedData, "keep.txt"), "utf8"),
    "unrelated fixture data",
  );
  await client.close();
  await transport.close();
  client = transport = null;
  // Recovery must also work when corrupt state prevents the dashboard opening.
  await ps(installArgs);
  await inspectPluginHost(located.stdout.trim(), home);
  const recovered = JSON.parse(
    await readFile(path.join(root, "install.json"), "utf8"),
  );
  await writeFile(path.join(recovered.dataRoot, "state.json"), "{broken-state");
  const broken = await inspectPluginHost(located.stdout.trim(), home);
  assert.ok(!broken?.serverInfo);
  const brokenDiagnosis = await ps([
    "-File",
    path.join(repo, "Doctor.ps1"),
    "-CodexHome",
    home,
  ]);
  assert.ok(JSON.parse(brokenDiagnosis.stdout).runtime.issues.length > 0);
  await ps([
    "-File",
    path.join(repo, "Uninstall.ps1"),
    "-CodexHome",
    home,
    "-ConfirmRemoval",
  ]);
  assert.equal(await exists(root), false);
  assert.equal(await exists(recovered.dataRoot), false);
  assert.equal(await activationStatus(recovered.id), 0);
  const inventory = await ps([
    "-Command",
    "$cli=Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation 'app/resources/codex.exe'; & $cli plugin list --json; exit $LASTEXITCODE",
  ]);
  assert.deepEqual(
    JSON.parse(inventory.stdout).installed.map((item) => item.pluginId),
    ["unrelated@unrelated-test"],
  );
  console.log(
    "Windows installer passed: native loader; offline Doctor; complete in-app removal; recovery with broken state; unrelated plugin and junction target retained.",
  );
} finally {
  await client?.close().catch(() => {});
  await transport?.close().catch(() => {});
  const receiptFile = path.join(home, "mod-manager/install.json");
  if (await exists(receiptFile)) {
    await ps([
      "-Command",
      ". (Join-Path $env:MOD_MANAGER_TEST_REPO 'manager/windows/Common.ps1'); . (Join-Path $env:MOD_MANAGER_TEST_REPO 'manager/windows/Activation.ps1'); $receipt=Read-ManagerReceipt (Join-Path $env:CODEX_HOME 'mod-manager/install.json'); Remove-ManagerActivation $receipt",
    ]);
  }
  // Keep a failed fixture for diagnosis; successful fixtures contain no manager.
  if (!(await exists(path.join(home, "mod-manager")))) {
    assert.equal(path.dirname(home), work);
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}
