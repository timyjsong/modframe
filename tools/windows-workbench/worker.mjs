import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWrite, nextJob } from "./queue.mjs";
import { verifyView } from "./backend.mjs";

const exec = promisify(execFile);
const kit = path.dirname(fileURLToPath(import.meta.url));
const state = path.join(process.env.LOCALAPPDATA, "WindowsWorkbench");
const results = path.join(process.env.ProgramData, "WindowsWorkbenchResults");
const market = path.join(state, "marketplace");
const plugin = path.join(market, "plugins", "rail-entry");
const viewPath = path.join(state, "active-view.js");
const options = {
  cwd: state,
  windowsHide: true,
  timeout: 60000,
  env: { ...process.env, CODEX_HOME: path.join(os.homedir(), ".codex") },
};

async function ps(script, extra = {}) {
  const powershell = path.join(
    process.env.SystemRoot,
    "System32/WindowsPowerShell/v1.0/powershell.exe",
  );
  const { stdout } = await exec(
    powershell,
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'\n" + script,
    ],
    { ...options, env: { ...options.env, ...extra } },
  );
  return stdout.trim();
}

async function initialize() {
  if (os.userInfo().username.toLowerCase() !== "workbench")
    throw Error("Use the local Workbench Windows user.");
  await mkdir(state, { recursive: true });
  const publisher = (
    await readFile(path.join(kit, "publisher.sid"), "utf8")
  ).trim();
  if (!/^S-1-(?:\d+-)+\d+$/.test(publisher))
    throw Error("Invalid publisher SID.");
  await ps(
    `
    $id=[Security.Principal.WindowsIdentity]::GetCurrent()
    if ($id.Name -ine ($env:COMPUTERNAME+'\\Workbench') -or (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {throw 'Use the standard Workbench account.'}
    [void][IO.Directory]::CreateDirectory($env:WB_RESULTS)
    $dir=Get-Item -LiteralPath $env:WB_RESULTS
    if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Unexpected results directory.'}
    $acl=Get-Acl -LiteralPath $dir.FullName
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $id.User.Value) {throw 'Unexpected results owner.'}
    $acl.SetAccessRuleProtection($true,$false)
    foreach ($pair in @(@($id.User.Value,'FullControl'),@('S-1-5-18','FullControl'),@('S-1-5-32-544','FullControl'),@($env:WB_PUBLISHER,'ReadAndExecute'))) {
      $sid=[Security.Principal.SecurityIdentifier]::new($pair[0])
      $rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,$pair[1],'ContainerInherit,ObjectInherit','None','Allow')
      $acl.SetAccessRule($rule)
    }
    Set-Acl -LiteralPath $dir.FullName -AclObject $acl
    $startup=[Environment]::GetFolderPath('Startup')
    $link=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $startup 'Windows Workbench.lnk'))
    $link.TargetPath=Join-Path $env:WB_KIT 'WindowsWorkbench.exe'
    $link.WorkingDirectory=$env:WB_KIT
    $link.WindowStyle=7
    $link.Save()
  `,
    { WB_RESULTS: results, WB_PUBLISHER: publisher, WB_KIT: kit },
  );
}

async function desktop() {
  const info = await ps(`
    $pkg=Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1
    if (!$pkg) {
      Add-AppxPackage -RegisterByFamilyName -MainPackage OpenAI.Codex_2p2nqsd0c76g0 -ErrorAction Stop
      $pkg=Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1
    }
    if (!$pkg) {throw 'ChatGPT unavailable.'}
    @{path=$pkg.InstallLocation;version=[string]$pkg.Version} | ConvertTo-Json -Compress
  `);
  const pkg = JSON.parse(info);
  return {
    version: pkg.version,
    cli: path.join(pkg.path, "app/resources/codex.exe"),
    app: path.join(pkg.path, "app/ChatGPT.exe"),
  };
}

async function ensurePlugin(cli) {
  const marker = path.join(state, "plugin-v1.installed");
  try {
    await stat(marker);
    return;
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  await cp(path.join(kit, "marketplace"), market, { recursive: true });
  const configFile = path.join(plugin, "mcp.json");
  const config = JSON.parse(await readFile(configFile, "utf8"));
  config.mcpServers["rail-entry"].env = {
    ...config.mcpServers["rail-entry"].env,
    DESKTOP_MODS_WORKBENCH_VIEW: viewPath,
  };
  await writeFile(configFile, JSON.stringify(config));
  await exec(cli, ["plugin", "marketplace", "add", market], options);
  await exec(
    cli,
    ["plugin", "add", "rail-entry@desktop-mods-experiments"],
    options,
  );
  await atomicWrite(marker, "1");
}

async function observe(app, cold) {
  let output;
  try {
    ({ stdout: output } = await exec(
      path.join(kit, "WindowsWorkbench.exe"),
      [cold ? "cold" : "observe", app],
      { ...options, timeout: 16 * 60000 },
    ));
  } catch (e) {
    output = e.stdout || "";
  }
  const [launch, rail] = output.trim().split(" ");
  if (
    !["registered-Start-entry", "already-running"].includes(launch) ||
    ![
      "plugin-button-visible",
      "rail-visible-plugin-button-unobserved",
      "rail-unobserved",
      "observation-error",
      "app-did-not-exit",
    ].includes(rail)
  )
    return { rail: "observation-unavailable" };
  return { launch, rail };
}

let activeJob = null;
const heartbeat = () =>
  atomicWrite(
    path.join(results, "worker.json"),
    JSON.stringify({
      version: 1,
      time: new Date().toISOString(),
      activeJob,
    }),
  );
async function execute(job, view) {
  activeJob = job.id;
  try {
    await heartbeat();
    if (job.kind === "status")
      return {
        outcome: "ready",
        platform: process.platform,
        arch: process.arch,
        osRelease: os.release(),
      };
    const { cli, app, version } = await desktop();
    await atomicWrite(viewPath, view);
    await ensurePlugin(cli);
    let backend;
    try {
      backend = (await verifyView(cli, options, view))
        ? "build-verified"
        : "build-mismatch";
    } catch {
      backend = "backend-unavailable";
    }
    const ui = await observe(app, job.kind === "cold-rail");
    const outcome =
      backend === "build-verified" && ui.rail === "plugin-button-visible"
        ? "passed"
        : "incomplete";
    return { outcome, packageVersion: version, backend, ...ui };
  } finally {
    activeJob = null;
  }
}

await initialize();
await heartbeat();
const timer = setInterval(() => heartbeat().catch(() => {}), 15000);
try {
  for (;;) {
    try {
      if (await nextJob(kit, results, execute)) {
        await heartbeat();
        continue;
      }
    } catch {
      console.error("Queue or results directory unavailable. Retrying.");
    }
    await sleep(3000);
  }
} finally {
  clearInterval(timer);
}
