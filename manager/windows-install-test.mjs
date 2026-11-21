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
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { importPackage } from "./cli.mjs";
import { writeJson } from "./files.mjs";
import { inspectPluginHost } from "./test-support/plugin-host.mjs";

if (process.platform !== "win32")
  throw Error("This check requires an installed ChatGPT Windows app.");
const repo = fileURLToPath(new URL("../", import.meta.url));
const run = promisify(execFile);
const work = path.join(repo, "work");
await mkdir(work, { recursive: true });
const home = await mkdtemp(path.join(work, "installer test "));
const env = { ...process.env, CODEX_HOME: home };
const ps = (args) =>
  run(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args],
    { windowsHide: true, env },
  );
const exists = async (file) => !!(await stat(file).catch(() => null));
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
  await ps(["-File", path.join(repo, "Install.ps1"), "-CodexHome", home]);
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
  const plugin = path.join(
    home,
    "plugins/cache/desktop-mods/mod-manager",
    receipt.version,
  );
  const data = receipt.dataRoot;
  assert.equal(
    typeof data,
    "string",
    "The native plugin loader must supply its data directory.",
  );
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
    await readFile(path.join(unrelatedData, "keep.txt"), "utf8"),
    "unrelated fixture data",
  );
  await client.close();
  await transport.close();
  client = transport = null;
  // Recovery must also work when corrupt state prevents the dashboard opening.
  await ps(["-File", path.join(repo, "Install.ps1"), "-CodexHome", home]);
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
  // Keep a failed fixture for diagnosis; successful fixtures contain no manager.
  if (!(await exists(path.join(home, "mod-manager")))) {
    assert.equal(path.dirname(home), work);
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}
