import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, readdir, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { openManagerGuest } from "../tools/windows-workbench/manager-guest.mjs";
import { importPackage } from "./cli.mjs";

if (process.platform !== "win32") throw Error("This check requires Windows.");
const visible = process.argv.includes("--visible");
const startupOnly = process.argv.includes("--startup-only");
const root = path.join(
  process.env.LOCALAPPDATA,
  "CodexDesktopMods/Development",
);
const profile = path.join(root, "chromium");
const codexHome = path.join(root, "codex");
const run = promisify(execFile);
const { stdout } = await run(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `
$ErrorActionPreference='Stop'
$devProfile=Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development/chromium'
if (@(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($devProfile,[StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count) { throw 'Development profile is busy.' }
$pkg=Get-AppxPackage -Name OpenAI.Codex
if (!$pkg) { throw 'ChatGPT package is unavailable.' }
[pscustomobject]@{family=$pkg.PackageFamilyName;version=[string]$pkg.Version} | ConvertTo-Json -Compress
`,
  ],
  { windowsHide: true },
);
const pkg = JSON.parse(stdout);
const portFile = path.join(profile, "DevToolsActivePort");
const readOptional = (file) =>
  readFile(file, "utf8").catch((error) => {
    if (["ENOENT", "EBUSY"].includes(error.code)) return "";
    throw error;
  });
const oldEndpoint = await readOptional(portFile);
const started = Date.now();
const child = spawn(
  path.join(
    process.env.LOCALAPPDATA,
    "Microsoft/WindowsApps",
    pkg.family,
    "chatgpt-desktop.exe",
  ),
  [
    ...(visible ? [] : ["--headless=new", "--no-startup-window"]),
    "--no-first-run",
    "--user-data-dir=" + profile,
    ...(startupOnly
      ? []
      : ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1"]),
  ],
  {
    windowsHide: !visible,
    stdio: "ignore",
    env: {
      ...process.env,
      CODEX_HOME: codexHome,
      CODEX_ELECTRON_USER_DATA_PATH: path.join(root, "electron"),
      CODEX_SPARKLE_ENABLED: "false",
    },
  },
);
let launchError;
child.on("error", (error) => {
  launchError = error;
});
const exited = new Promise((resolve) => child.once("close", resolve));
let browser,
  session,
  guest,
  verified = false;
async function until(check, label, timeout = 45000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (launchError) throw launchError;
    if (child.exitCode !== null) throw Error("The development app exited.");
    const value = await check();
    if (value) return value;
    await delay(200);
  }
  throw Error("Timed out: " + label);
}
try {
  const parent = path.join(codexHome, "plugins/data/agent-plugins");
  const dataRoot = await until(async () => {
    const folders = await readdir(parent, { withFileTypes: true });
    for (const folder of folders.filter((item) => item.isDirectory())) {
      const directory = path.join(parent, folder.name);
      const marker = await readOptional(
        path.join(directory, "mod-manager.json"),
      );
      if (!marker) continue;
      try {
        if (Date.parse(JSON.parse(marker).startedAt) >= started)
          return directory;
      } catch {
        /* A write can be in progress. */
      }
    }
  }, "plugin initialization");
  if (startupOnly) {
    assert.equal(
      await readOptional(portFile),
      oldEndpoint,
      "No debugging endpoint should be published.",
    );
    const state = JSON.parse(
      (await readOptional(path.join(dataRoot, "state.json"))) || '{"mods":{}}',
    );
    console.log(
      JSON.stringify({
        packageVersion: pkg.version,
        profile: "development",
        debugging: false,
        pluginInitialized: true,
        installedMods: Object.values(state.mods).filter((mod) => mod.installed)
          .length,
      }),
    );
  } else {
    const endpoint = await until(async () => {
      const text = await readOptional(portFile);
      const [port, route] = text.trim().split(/\r?\n/);
      return text !== oldEndpoint &&
        /^\d+$/.test(port) &&
        /^\/devtools\/browser\/[\w-]+$/.test(route)
        ? "ws://127.0.0.1:" + port + route
        : null;
    }, "test connection");
    browser = await chromium.connectOverCDP(endpoint);
    session = await browser.newBrowserCDPSession();
    const { processInfo } = await session.send("SystemInfo.getProcessInfo");
    assert.ok(
      processInfo.some(
        (item) => item.type === "browser" && item.id === child.pid,
      ),
    );
    verified = true;
    if (visible) {
      console.log("Mod Manager development profile ready.");
      await exited;
    } else {
      for (const id of ["pulse", "activation-counter"])
        importPackage(
          fileURLToPath(new URL("./fixtures/" + id, import.meta.url)),
          dataRoot,
        );
      const page = await until(async () => {
        for (const candidate of browser.contexts()[0].pages()) {
          if (
            candidate.url().split(/[?#]/)[0] === "app://-/index.html" &&
            !/avatar-overlay|detached-window/.test(candidate.url()) &&
            (await candidate
              .locator("[data-app-navigation-rail]")
              .isVisible()
              .catch(() => false))
          )
            return candidate;
        }
      }, "signed-in development page");
      const rail = page.locator("[data-app-navigation-rail]");
      const view = page.locator('webview[title="Mod Manager"]');
      if (await view.isVisible())
        await rail
          .locator('button[data-sidebar-destination^="builtin:"]')
          .first()
          .click();
      await rail
        .getByRole("button", { name: /^(Explore|Your stuff)$/i })
        .click();
      const menuEntry = page
        .locator("[data-explore-row]")
        .getByText("Mod Manager", { exact: true });
      await menuEntry.first().waitFor({ state: "visible", timeout: 30000 });
      assert.equal(
        await menuEntry.count(),
        1,
        "There must be exactly one Mod Manager Explore entry.",
      );
      await menuEntry.click();
      await view.waitFor({ state: "visible", timeout: 30000 });
      // The runtime discovers added packages when the page requests a refresh.
      // A fresh backend has an empty catalog, so the guest's ready check accepts its empty state too.
      guest = await openManagerGuest(endpoint, child.pid);
      await guest.click("#refresh");
      await until(
        async () =>
          (await guest.text("#dashboard-status")) === "Library refreshed.",
        "library refresh",
      );
      await until(
        async () => (await guest.count("#mods .entry")) === 2,
        "two fixture mods",
      );
      for (const name of ["Background Pulse", "Activation Counter"]) {
        await guest.click(`[aria-label="View ${name} details"]`);
        if ((await guest.text("#install")) === "Install") {
          await guest.click("#install");
          await until(async () => {
            const status = await guest.text("#dialog-status");
            if (status && !status.startsWith("Installed."))
              throw Error("Native install: " + status);
            return (await guest.text("#version")).includes("Active");
          }, "fixture activation");
        }
        await guest.click("#close");
      }
      const data = async (id) =>
        JSON.parse(
          await readFile(path.join(dataRoot, "data", id + ".json"), "utf8"),
        );
      const counter = (await data("activation-counter")).activations;
      await guest.click('[aria-label="View Background Pulse details"]');
      await guest.click("#settings");
      await guest.fill('[name="interval"]', "100");
      await guest.fill('[name="label"]', "Development pulse");
      await guest.click("#save-settings");
      await until(
        async () => (await guest.text("#dialog-status")) === "Settings saved.",
        "saved settings",
      );
      if (await guest.checked("#enabled")) await guest.click("#enabled");
      await until(
        async () => (await guest.text("#version")).includes("Disabled"),
        "disabled mod",
      );
      const paused = (await data("pulse")).count;
      await delay(350);
      assert.equal((await data("pulse")).count, paused);
      assert.equal((await data("activation-counter")).activations, counter);
      await guest.click("#enabled");
      await until(
        async () => (await guest.text("#version")).includes("Active"),
        "enabled mod",
      );
      await guest.click("#close");
      await guest.click("#installed");
      assert.equal(await guest.count("#mods .entry"), 2);
      const outputs = fileURLToPath(
        new URL("../work/platform-native/", import.meta.url),
      );
      await mkdir(outputs, { recursive: true });
      await page.screenshot({ path: path.join(outputs, "manager.png") });
      await rail
        .locator('button[data-sidebar-destination^="builtin:"]')
        .first()
        .click();
      await view.waitFor({ state: "hidden" });
      const before = (await data("pulse")).count;
      await delay(400);
      assert.ok(
        (await data("pulse")).count > before,
        "Mods must run with the manager closed.",
      );
      assert.equal(await page.locator("[data-rail-pins-owned]").count(), 0);
      console.log(
        "Native plugin passed: one Explore entry; two installs; generic settings; independent live toggles; background work with manager closed.",
      );
    }
  }
} catch (error) {
  if (guest) {
    console.log(
      JSON.stringify({
        dialog: await guest.text("#dialog-status").catch(() => ""),
        install: await guest.text("#install").catch(() => ""),
        disabled: await guest.attribute("#install", "disabled").catch(() => ""),
        status: await guest.text("#version").catch(() => ""),
        warning: await guest.text("#mod-warning").catch(() => ""),
      }),
    );
  }
  const failedPage = browser
    ?.contexts()[0]
    ?.pages()
    .find((page) => page.url().split(/[?#]/)[0] === "app://-/index.html");
  if (failedPage) {
    const outputs = fileURLToPath(
      new URL("../work/platform-native/", import.meta.url),
    );
    await mkdir(outputs, { recursive: true });
    await failedPage
      .screenshot({ path: path.join(outputs, "failure.png") })
      .catch(() => {});
  }
  throw error;
} finally {
  guest?.close();
  if (verified && child.exitCode === null)
    await session.send("Browser.close").catch(() => {});
  await browser?.close().catch(() => {});
  if (child.pid && child.exitCode === null) {
    await Promise.race([exited, delay(2000)]);
    if (child.exitCode === null) child.kill();
  }
  await exited;
}
