import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { setTimeout as delay } from "node:timers/promises";
import { createManager } from "../runtime.mjs";
import { importPackage } from "../cli.mjs";
import { readJson } from "../files.mjs";
import { checkPackageLifecycle } from "../test-support/package-lifecycle.mjs";

test(
  "dashboard installs two mods, edits generic settings, isolates toggles and reports diagnostics",
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(path.join(tmpdir(), "mod-manager-ui-"));
    for (const id of ["pulse", "activation-counter"])
      importPackage(
        fileURLToPath(new URL("../fixtures/" + id, import.meta.url)),
        root,
      );
    const manager = await createManager({
      workerUrl: new URL("../mod-worker.mjs", import.meta.url),
      dataRoot: root,
    });
    let browser;
    t.after(async () => {
      await browser?.close();
      await manager.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    });
    browser = await chromium.launch({
      channel: process.env.DESKTOP_MODS_BROWSER || "msedge",
      headless: true,
    });
    const page = await browser.newPage({
      viewport: { width: 1200, height: 820 },
    });
    const errors = [];
    let removalRequests = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    const operations = {
      list_mods: () => manager.snapshot(),
      refresh_library: () => manager.refresh(),
      install_mod: ({ id }) => manager.install(id),
      rollback_mod: ({ id }) => manager.rollback(id),
      begin_mod_import: ({ files }) => manager.beginImport(files),
      write_mod_import: (chunk) => manager.writeImport(chunk),
      finish_mod_import: ({ token }) => manager.finishImport(token),
      cancel_mod_import: ({ token }) => manager.cancelImport(token),
      uninstall_mod: ({ id }) => manager.uninstall(id),
      set_mod_enabled: ({ id, enabled }) => manager.setEnabled(id, enabled),
      set_mod_settings: ({ id, settings }) => manager.setSettings(id, settings),
      uninstall_manager: ({ confirmRemoval }) => {
        assert.equal(confirmRemoval, true);
        removalRequests++;
        return { removalRequested: true };
      },
    };
    await page.exposeFunction("managerRequest", async (name, args) => {
      if (!operations[name]) throw Error("Unexpected UI request.");
      return { ...(await operations[name](args)), canUninstallManager: true };
    });
    await page.setContent(
      readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
    );
    const script = readFileSync(
      new URL("../ui/dashboard.mjs", import.meta.url),
      "utf8",
    ).replace("export function dashboard", "function dashboard");
    await page.addScriptTag({
      content: script + "\ndashboard(window.managerRequest).load();",
    });
    const open = (name) =>
      page
        .getByRole("button", { name: "View " + name + " details", exact: true })
        .click();
    const done = () =>
      page.getByRole("button", { name: "Back to mods", exact: true }).click();
    const status = () => page.locator("#dialog-status");
    await open("Background Pulse");
    await page.getByRole("button", { name: "Install", exact: true }).click();
    await status().filter({ hasText: "Installed." }).waitFor();
    await done();
    await open("Activation Counter");
    await page.getByRole("button", { name: "Install", exact: true }).click();
    await status().filter({ hasText: "Installed." }).waitFor();
    await done();
    await page.getByRole("button", { name: "Installed", exact: true }).click();
    assert.equal(await page.locator("#mods li").count(), 2);
    await checkPackageLifecycle({
      ui: {
        inspect: (callback) => page.evaluate(callback),
        text: (selector) => page.locator(selector).textContent(),
        click: (selector) => page.locator(selector).click(),
        setInputFiles: (selector, files) =>
          page.locator(selector).setInputFiles(files[0]),
        screenshot: () => page.screenshot(),
      },
      library: () => page.locator("#library").click(),
      dataRoot: root,
      output: path.join(root, "evidence"),
    });
    assert.equal(
      readJson(path.join(root, "data/activation-counter.json")).activations,
      1,
    );
    await open("Background Pulse");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page
      .getByLabel("Interval (milliseconds)", { exact: true })
      .fill("100");
    await page
      .getByLabel("Label", { exact: true })
      .fill("Native-style settings");
    await page.getByRole("button", { name: "Save settings" }).click();
    await status().filter({ hasText: "Settings saved." }).waitFor();
    await page
      .getByRole("switch", { name: "Enable Background Pulse" })
      .uncheck();
    await status().filter({ hasText: "Preference saved." }).waitFor();
    const data = () => readJson(path.join(root, "data/pulse.json"));
    const paused = data().count;
    await delay(250);
    assert.equal(data().count, paused);
    assert.equal(
      readJson(path.join(root, "data/activation-counter.json")).activations,
      1,
    );
    await page.getByRole("switch", { name: "Enable Background Pulse" }).check();
    await status().filter({ hasText: "Preference saved." }).waitFor();
    await done();
    await open("Activation Counter");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page
      .getByLabel("Category", { exact: true })
      .selectOption("Verification");
    await page.getByRole("button", { name: "Save settings" }).click();
    await status().filter({ hasText: "Settings saved." }).waitFor();
    await done();
    const screenshots = fileURLToPath(
      new URL("../../work/platform-ui/", import.meta.url),
    );
    mkdirSync(screenshots, { recursive: true });
    await page.screenshot({ path: path.join(screenshots, "installed.png") });
    await page
      .getByRole("button", { name: "Diagnostics", exact: true })
      .click();
    assert.match(
      await page.locator("#capabilities").textContent(),
      /Main-app UI integration is not connected/,
    );
    await page.screenshot({ path: path.join(screenshots, "diagnostics.png") });
    await page.getByRole("button", { name: "Installed", exact: true }).click();
    await open("Background Pulse");
    await page.getByRole("button", { name: "Uninstall", exact: true }).click();
    await status().filter({ hasText: "Uninstalled." }).waitFor();
    await done();
    assert.equal(await page.locator("#mods li").count(), 1);
    await page.getByRole("button", { name: "Library", exact: true }).click();
    assert.equal(await page.locator("#mods li").count(), 2);
    await page
      .getByRole("button", { name: "Manager settings", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: "Uninstall Mod Manager and all mods",
        exact: true,
      })
      .click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(removalRequests, 0);
    await page
      .getByRole("button", {
        name: "Uninstall Mod Manager and all mods",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: "Uninstall everything", exact: true })
      .click();
    await page.locator("#removal-result").waitFor({ state: "visible" });
    assert.equal(removalRequests, 1);
    assert.equal(await page.locator("#workspace").isVisible(), false);
    assert.deepEqual(errors, []);
  },
);
