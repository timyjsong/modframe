import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { openManagerGuest } from "../tools/windows-workbench/manager-guest.mjs";
import { importPackage } from "./cli.mjs";
import { checkNativeNavigation } from "./test-support/native-navigation.mjs";
import { installSidebarControl } from "./test-support/sidebar-control.mjs";
import { verifyInstall } from "../tools/windows-workbench/rail-install.mjs";
import { verifyAdditionalPins } from "../tools/windows-workbench/rail-acceptance.mjs";
import { connectService } from "./service-client.mjs";
import { createChatFixture } from "./test-support/chat-fixture.mjs";
import { auditDashboard } from "./test-support/dashboard-audit.mjs";
import { checkPackageLifecycle } from "./test-support/package-lifecycle.mjs";

if (process.platform !== "win32") throw Error("This check requires Windows.");
const visible = process.argv.includes("--visible");
const startupOnly = process.argv.includes("--startup-only");
const observeStartup = process.argv.includes("--observe-startup");
const requireActivation = process.argv.includes("--require-activation");
if (requireActivation && !observeStartup)
  throw Error("--require-activation requires --observe-startup.");
if (observeStartup && !startupOnly)
  throw Error("--observe-startup requires --startup-only.");
const uninstall = process.argv.includes("--uninstall");
const requireNativeUi = process.argv.includes("--require-native-ui");
const expectAbsent = process.argv.includes("--expect-absent");
const expectFailure = process.argv.includes("--expect-plugin-failure");
const sidebarControl = process.argv.includes("--sidebar-control");
const probeDisplayModes = process.argv.includes("--display-modes");
const navigation = process.argv.includes("--navigation") || sidebarControl;
const railAcceptance = process.argv.includes("--rail-acceptance");
const railTest = process.argv.includes("--rail") || railAcceptance;
const dashboardAudit = process.argv.includes("--dashboard-audit");
const packageLifecycle = process.argv.includes("--package-lifecycle");
if (packageLifecycle && !dashboardAudit)
  throw Error("--package-lifecycle requires --dashboard-audit.");
if (
  dashboardAudit &&
  (visible ||
    startupOnly ||
    navigation ||
    railTest ||
    uninstall ||
    expectAbsent ||
    expectFailure)
)
  throw Error(
    "--dashboard-audit runs by itself in the headless development profile.",
  );
if (
  railTest &&
  (visible ||
    startupOnly ||
    navigation ||
    uninstall ||
    expectAbsent ||
    expectFailure)
)
  throw Error("--rail runs by itself in the headless development profile.");
if (probeDisplayModes && !navigation)
  throw Error("--display-modes requires --navigation or --sidebar-control.");
if (
  navigation &&
  (visible || startupOnly || uninstall || expectAbsent || expectFailure)
)
  throw Error(
    "--navigation must run by itself in the headless development profile.",
  );
const developmentRoot = path.join(
  process.env.LOCALAPPDATA,
  "CodexDesktopMods/Development",
);
const profileArgument = process.argv.indexOf("--profile-root");
const root =
  profileArgument < 0
    ? developmentRoot
    : path.resolve(process.argv[profileArgument + 1]);
if (
  root !== developmentRoot &&
  !root.startsWith(path.join(developmentRoot, "test-profiles") + path.sep)
)
  throw Error(
    "Additional native test profiles must stay under Development/test-profiles.",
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
$devProfile=$env:MOD_MANAGER_TEST_PROFILE
if (@(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($devProfile,[StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count) { throw 'Development profile is busy.' }
$pkg=Get-AppxPackage -Name OpenAI.Codex
if (!$pkg) { throw 'ChatGPT package is unavailable.' }
[pscustomobject]@{family=$pkg.PackageFamilyName;version=[string]$pkg.Version;cli=(Join-Path $pkg.InstallLocation 'app/resources/codex.exe')} | ConvertTo-Json -Compress
`,
  ],
  {
    windowsHide: true,
    env: { ...process.env, MOD_MANAGER_TEST_PROFILE: profile },
  },
);
const pkg = JSON.parse(stdout);
const portFile = path.join(profile, "DevToolsActivePort");
const readOptional = (file) =>
  readFile(file, "utf8").catch((error) => {
    if (["ENOENT", "EBUSY"].includes(error.code)) return "";
    throw error;
  });
const oldEndpoint = await readOptional(portFile);
const removeSidebarControl = sidebarControl
  ? await installSidebarControl(
      pkg.cli,
      codexHome,
      path.join(root, "test-fixtures"),
    )
  : null;
const started = Date.now();
const chatFixture = railTest
  ? await createChatFixture(pkg.cli, codexHome, root)
  : null;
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
    stdio: ["ignore", "ignore", "pipe"],
    env: {
      ...process.env,
      CODEX_HOME: codexHome,
      CODEX_ELECTRON_USER_DATA_PATH: path.join(root, "electron"),
      CODEX_SPARKLE_ENABLED: "false",
    },
  },
);
let launchError;
let launchLog = "";
child.stderr.on("data", (chunk) => {
  launchLog = (launchLog + chunk.toString()).slice(-64000);
});
child.on("error", (error) => {
  launchError = error;
});
// A crash reporter can inherit stderr and keep "close" pending after the
// owned app exits. Process lifetime, not inherited pipe lifetime, owns cleanup.
const exited = new Promise((resolve) => {
  child.once("exit", resolve);
  child.once("error", resolve);
});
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
  const dataRoot =
    // Navigation, like the dashboard audit, must also work when ChatGPT reuses
    // cached plugin metadata and starts the backend only after opening its page.
    railTest || observeStartup || uninstall || dashboardAudit || navigation
      ? JSON.parse(
          await readFile(
            path.join(codexHome, "mod-manager/install.json"),
            "utf8",
          ),
        ).dataRoot
      : expectAbsent || expectFailure
        ? null
        : await until(async () => {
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
    let runtimeStarted;
    if (observeStartup) {
      runtimeStarted = false;
      const deadline = Date.now() + (requireActivation ? 160000 : 25000);
      while (Date.now() < deadline) {
        let client;
        try {
          client = await connectService(dataRoot, child.pid);
          runtimeStarted = (await client.snapshot()).capabilities.includes(
            "app.ui",
          );
          if (runtimeStarted) break;
        } catch {
          /* A cached plugin may not start its backend on this launch. */
        } finally {
          client?.disconnect();
        }
        await delay(250);
      }
    }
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
        launchedPid: child.pid,
        debugging: false,
        pluginInitialized: observeStartup
          ? Date.parse(
              JSON.parse(
                (await readOptional(path.join(dataRoot, "mod-manager.json"))) ||
                  "{}",
              ).startedAt,
            ) >= started
          : true,
        runtimeStarted,
        installedMods: Object.values(state.mods).filter((mod) => mod.installed)
          .length,
      }),
    );
    if (requireActivation) {
      const activation = await until(
        async () => {
          const text = await readOptional(
            path.join(dataRoot, `activation-${child.pid}.json`),
          );
          return text ? JSON.parse(text) : null;
        },
        "event helper completion",
        90000,
      );
      assert.equal(activation.active, true, activation.error);
      assert.ok(
        runtimeStarted,
        "The Windows activation event must start the native mod runtime.",
      );
      const startupRuntime = await connectService(dataRoot, child.pid);
      try {
        const snapshot = await startupRuntime.snapshot();
        const mods = snapshot.mods.filter(
          (mod) => mod.installed && mod.enabled,
        );
        const report = {
          version: snapshot.version,
          mods: mods.map(({ id, status, error, startup }) => ({
            id,
            status,
            error,
            startup,
          })),
        };
        await mkdir(path.join(root, "diagnostics"), { recursive: true });
        await writeFile(
          path.join(root, "diagnostics", `startup-${child.pid}.json`),
          JSON.stringify(report, null, 2),
        );
        console.log(JSON.stringify(report));
        for (const mod of mods)
          assert.equal(
            mod.status,
            "active",
            `Native startup: ${mod.id}: ${mod.error || mod.unavailable}`,
          );
      } finally {
        startupRuntime.disconnect();
      }
      const expected = Object.entries(state.mods)
        .filter(
          ([id, mod]) => id === "rail-pins" && mod.installed && mod.enabled,
        )
        .map(([id]) => id);
      // Connecting the manager precedes asynchronous mod activation. Read the
      // completed UI state, not the first connected-but-empty status report.
      const status = await until(
        async () => {
          const text = await readOptional(
            path.join(dataRoot, `native-ui-status-${child.pid}.json`),
          );
          let status;
          try {
            status = JSON.parse(text);
          } catch {
            return null;
          }
          if (
            status.connected &&
            expected.every((id) => status.activeMods.includes(id))
          )
            return status;
          const runtime = await connectService(dataRoot, child.pid);
          try {
            const snapshot = await runtime.snapshot();
            const failure = snapshot.mods.find(
              (mod) =>
                expected.includes(mod.id) &&
                ["error", "blocked"].includes(mod.status),
            );
            if (failure)
              throw Error(
                "Native startup: " +
                  failure.id +
                  ": " +
                  (failure.error || failure.unavailable),
              );
          } finally {
            runtime.disconnect();
          }
          return null;
        },
        "enabled UI mods to mount without opening Modframe",
        15000,
      );
      console.log(
        JSON.stringify({
          activeUiMods: status.activeMods,
          openedManagerPage: false,
        }),
      );
    }
  } else {
    const endpoint = await until(
      async () => {
        const text = await readOptional(portFile);
        const [port, route] = text.trim().split(/\r?\n/);
        const fromFile =
          text !== oldEndpoint &&
          /^\d+$/.test(port) &&
          /^\/devtools\/browser\/[\w-]+$/.test(route)
            ? "ws://127.0.0.1:" + port + route
            : null;
        // Windows can deny Chromium's port-file write while a reader owns it.
        // The spawned child's stderr provides the same endpoint; the browser
        // PID is still verified below before any interaction.
        const fromChild = launchLog.match(
          /^DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+)\s*$/m,
        )?.[1];
        return fromFile ?? fromChild ?? null;
      },
      "test connection",
      90000,
    );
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
      console.log("Modframe development profile ready.");
      await exited;
    } else {
      for (const id of dataRoot && !navigation && !dashboardAudit
        ? ["pulse", "activation-counter"]
        : [])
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
      if (dashboardAudit) {
        await auditDashboard(
          page,
          () => openManagerGuest(endpoint, child.pid),
          path.join(root, "diagnostics/dashboard-audit"),
        );
        if (packageLifecycle) {
          await page.setViewportSize({ width: 1280, height: 860 });
          guest = await openManagerGuest(endpoint, child.pid);
          const bounds = await page
            .locator('webview[title="Modframe"]')
            .boundingBox();
          await guest.viewport(
            Math.floor(bounds.width),
            Math.floor(bounds.height),
          );
          const result = await checkPackageLifecycle({
            ui: guest,
            dataRoot,
            output: path.join(root, "diagnostics/package-lifecycle"),
            library: async () => {
              await page
                .locator("[data-mod-manager-navigation]")
                .getByText("Library", { exact: true })
                .click();
              await until(
                () =>
                  guest.inspect(
                    () => document.querySelector("#details").hidden,
                  ),
                "library page",
              );
            },
          });
          console.log("Native package lifecycle: " + JSON.stringify(result));
        }
      } else if (railTest) {
        const mode = page.getByRole("button", {
          name: "Switch mode, current mode: ChatGPT",
          exact: true,
        });
        if (await mode.isVisible()) {
          await mode.click();
          await page.getByRole("menuitem", { name: /^Codex/ }).click();
        }
        importPackage(
          fileURLToPath(new URL("../dist/mods/rail-pins", import.meta.url)),
          dataRoot,
        );
        assert.equal(
          await page.evaluate(
            () => !!window[Symbol.for("mod-manager.dev.rail")],
          ),
          false,
        );
        const counterFile = path.join(dataRoot, "data/activation-counter.json");
        let before;
        await verifyInstall(page, endpoint, child.pid, {
          platform: true,
          fixtureId: chatFixture.id,
          keepInstalled: true,
          beforeDetails: async () => {
            await until(
              async () => {
                const record = await readOptional(
                  path.join(dataRoot, `activation-${child.pid}.json`),
                );
                if (!record) return false;
                const activation = JSON.parse(record);
                if (!activation.active) throw Error(activation.error);
                // The event helper authenticates the new service before it
                // reports success; the native UI connects before that service
                // publishes its descriptor and is not itself a ready signal.
                return true;
              },
              "automatic native attachment",
              120000,
            );
            const runtime = await connectService(dataRoot, child.pid);
            try {
              await runtime.refresh();
              const counter = (await runtime.snapshot()).mods.find(
                (mod) => mod.id === "activation-counter",
              );
              if (!counter?.installed)
                await runtime.install("activation-counter");
              assert.equal(
                (await runtime.snapshot()).mods.find(
                  (mod) => mod.id === "activation-counter",
                ).status,
                "active",
              );
            } finally {
              runtime.disconnect();
            }
            before ??= await readOptional(counterFile);
          },
          savedPins: async () => {
            const text = await readOptional(
              path.join(dataRoot, "data/rail-pins.ui.json"),
            );
            return text ? JSON.parse(text).pins.map((pin) => pin.key) : [];
          },
        });
        if (railAcceptance)
          await verifyAdditionalPins(page, {
            fixtureId: chatFixture.id,
            savedPins: async () => {
              const text = await readOptional(
                path.join(dataRoot, "data/rail-pins.ui.json"),
              );
              return text ? JSON.parse(text).pins.map((pin) => pin.key) : [];
            },
          });
        assert.equal(
          await readOptional(counterFile),
          before,
          "Rail Pins restarted an unrelated mod.",
        );
        console.log(
          "Modframe Rail Pins passed without the development renderer injector.",
        );
      } else if (navigation) {
        const title = sidebarControl ? "Sidebar control" : "Modframe";
        const state = JSON.parse(
          (await readOptional(path.join(dataRoot, "state.json"))) ||
            '{"mods":{}}',
        );
        const report = {
          packageVersion: pkg.version,
          profile: "development",
          view: title,
          installedMods: Object.values(state.mods).filter(
            (mod) => mod.installed,
          ).length,
          ...(await checkNativeNavigation(
            page,
            () => openManagerGuest(endpoint, child.pid, title),
            { title, probeDisplayModes },
          )),
        };
        const output = path.join(
          root,
          "diagnostics",
          sidebarControl ? "sidebar-control.json" : "navigation.json",
        );
        await mkdir(path.dirname(output), { recursive: true });
        await writeFile(output, JSON.stringify(report, null, 2) + "\n");
        console.log(JSON.stringify(report));
        assert.ok(
          report.passed,
          "Native page requirements failed; see " + output,
        );
      } else {
        const rail = page.locator("[data-app-navigation-rail]");
        const view = page.locator('webview[title="Modframe"]');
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
          .getByText("Modframe", { exact: true });
        if (expectAbsent || expectFailure) {
          await page
            .locator("[data-explore-row]")
            .first()
            .waitFor({ state: "visible" });
          await delay(2000);
          if (expectAbsent)
            await until(
              async () => (await menuEntry.count()) === 0,
              "removed manager to disappear from Explore",
              30000,
            );
          await rail
            .locator('button[data-sidebar-destination^="builtin:"]')
            .first()
            .click();
          assert.ok(await rail.isVisible());
          assert.equal(child.exitCode, null);
          console.log(
            expectAbsent
              ? "Native relaunch passed: Modframe is absent from Explore; ChatGPT remains usable."
              : "Native failure isolation passed: ChatGPT opens and navigation works with broken manager state.",
          );
        } else {
          await menuEntry.first().waitFor({ state: "visible", timeout: 30000 });
          assert.equal(
            await menuEntry.count(),
            1,
            "There must be exactly one Modframe Explore entry.",
          );
          await menuEntry.click();
          await view.waitFor({ state: "visible", timeout: 30000 });
          // The runtime discovers added packages when the page requests a refresh.
          // A fresh backend has an empty catalog, so the guest's ready check accepts its empty state too.
          guest = await openManagerGuest(endpoint, child.pid);
          if (uninstall) {
            if (requireNativeUi)
              await page
                .locator("[data-rail-pins-section]")
                .waitFor({ state: "attached" });
            await guest.click("#manager-settings");
            await guest.click("#remove-manager");
            await guest.click("#cancel-removal");
            assert.ok(
              await readOptional(
                path.join(codexHome, "mod-manager/install.json"),
              ),
            );
            await guest.click("#remove-manager");
            await guest.click("#confirm-remove-manager");
            await until(async () => {
              const error = await guest.text("#removal-error");
              if (error) throw Error(error);
              return (await guest.text("#removal-result")).includes(
                "Uninstall requested.",
              );
            }, "uninstall request acknowledgment");
            await rail
              .locator('button[data-sidebar-destination^="builtin:"]')
              .first()
              .click();
            assert.ok(await rail.isVisible());
            if (requireNativeUi)
              await page
                .locator("[data-rail-pins-section]")
                .waitFor({ state: "detached" });
            console.log(
              "Native uninstall request passed: cancel preserves installation; confirmation stops mods; ChatGPT navigation still works.",
            );
          } else {
            await guest.click("#refresh");
            await until(
              async () =>
                (await guest.text("#dashboard-status")) ===
                "Library refreshed.",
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
                await readFile(
                  path.join(dataRoot, "data", id + ".json"),
                  "utf8",
                ),
              );
            const counter = (await data("activation-counter")).activations;
            await guest.click('[aria-label="View Background Pulse details"]');
            await guest.click("#settings");
            await guest.fill('[name="interval"]', "100");
            await guest.fill('[name="label"]', "Development pulse");
            await guest.click("#save-settings");
            await until(
              async () =>
                (await guest.text("#dialog-status")) === "Settings saved.",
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
            assert.equal(
              (await data("activation-counter")).activations,
              counter,
            );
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
              "Mods must run after leaving the Modframe page.",
            );
            assert.equal(
              await page.locator("[data-rail-pins-owned]").count(),
              0,
            );
            console.log(
              "Native plugin passed: one Explore entry; two installs; generic settings; independent live toggles; background work after leaving the Modframe page.",
            );
          }
        }
      }
    }
  }
} catch (error) {
  console.error(error.stack || error.message);
  await mkdir(path.join(root, "diagnostics"), { recursive: true });
  await writeFile(
    path.join(root, "diagnostics/native-test-launch.log"),
    launchLog,
  );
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
  if (failedPage && !navigation) {
    const outputs = path.join(root, "diagnostics");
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
  child.stderr.destroy();
  await removeSidebarControl?.();
  await chatFixture?.remove();
}

if (uninstall) {
  const receiptFile = path.join(codexHome, "mod-manager/install.json");
  for (
    let attempt = 0;
    attempt < 300 && (await readOptional(receiptFile));
    attempt++
  ) {
    const status = await readOptional(
      path.join(codexHome, "mod-manager/uninstall-status.json"),
    );
    if (status) {
      const report = JSON.parse(status.replace(/^\uFEFF/, ""));
      if (report.status === "failed") throw Error(report.message);
    }
    await delay(100);
  }
  assert.equal(
    await readOptional(receiptFile),
    "",
    "Removal must finish after quitting the development app.",
  );
  console.log("Native uninstall completed after quitting the development app.");
}
