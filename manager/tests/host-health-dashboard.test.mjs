import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { hostHealth } from "../host-health.mjs";

test(
  "dashboard explains blocked native mods, preserves independent controls and labels stale status",
  { timeout: 60000 },
  async (t) => {
    const browser = await chromium.launch({
      channel: process.env.DESKTOP_MODS_BROWSER || "msedge",
      headless: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1200, height: 820 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const state = {
      version: "test",
      apiVersion: 1,
      canUninstallManager: true,
      capabilities: [],
      issues: [],
      mods: [
        {
          id: "rail-pins",
          name: "Rail Pins",
          status: "blocked",
          capabilities: ["app.ui"],
          error: "Unavailable capabilities: app.ui",
        },
        {
          id: "background",
          name: "Background Mod",
          status: "active",
          capabilities: [],
          error: "",
        },
      ].map((mod) => ({
        ...mod,
        description: "Synthetic mod",
        version: "1.0.0",
        installed: true,
        enabled: true,
        settings: {},
        settingsSchema: {},
      })),
    };
    let disconnected = false;
    const calls = [];
    await page.exposeFunction("managerRequest", async (tool, args) => {
      calls.push({ tool, args });
      if (disconnected) throw Error("The mod runtime stopped.");
      if (tool === "set_mod_enabled") {
        const mod = state.mods.find((entry) => entry.id === args.id);
        mod.enabled = args.enabled;
        mod.status = args.enabled ? "blocked" : "disabled";
        mod.error = args.enabled ? "Unavailable capabilities: app.ui" : "";
      }
      return {
        ...structuredClone(state),
        hostHealth: hostHealth(state, {
          nativeIncluded: true,
          failure: { code: 12 },
        }),
      };
    });
    await page.setContent(
      await readFile(new URL("../ui/index.html", import.meta.url), "utf8"),
    );
    const script = (
      await readFile(new URL("../ui/dashboard.mjs", import.meta.url), "utf8")
    ).replace("export function dashboard", "function dashboard");
    await page.addScriptTag({
      content: script + "\ndashboard(window.managerRequest).load();",
    });
    await page.locator("#health-notice").waitFor({ state: "visible" });
    assert.match(
      await page.locator("#health-title").textContent(),
      /compatibility update needed/,
    );
    await page
      .getByRole("button", { name: "View diagnostics", exact: true })
      .click();
    assert.equal(
      await page
        .locator("#page-title")
        .evaluate((el) => el === document.activeElement),
      true,
    );
    assert.match(
      await page.locator("#host-affected").textContent(),
      /Rail Pins/,
    );
    assert.doesNotMatch(
      await page.locator("#host-affected").textContent(),
      /Background Mod/,
    );
    assert.match(
      await page.locator("#host-action").textContent(),
      /compatible Mod Manager release/,
    );
    assert.equal(await page.locator("#health-notice").isVisible(), false);
    await page.locator("#refresh").click();
    await page
      .locator("#dashboard-status")
      .filter({ hasText: "Status refreshed." })
      .waitFor();
    assert.equal(calls.at(-1).tool, "list_mods");

    await page.getByRole("button", { name: "Library", exact: true }).click();
    await page
      .getByRole("button", { name: "View Rail Pins details", exact: true })
      .click();
    assert.equal(await page.locator("#retry").isVisible(), false);
    assert.match(
      await page.locator("#mod-warning").textContent(),
      /compatible Mod Manager release/,
    );
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page
      .getByRole("switch", { name: "Enable Rail Pins", exact: true })
      .uncheck();
    await page
      .locator("#dialog-status")
      .filter({ hasText: "Preference saved." })
      .waitFor();
    await page.getByRole("button", { name: "Back to mods", exact: true }).click();
    assert.equal(await page.locator("#health-notice").isVisible(), false);
    assert.equal(state.mods[1].enabled, true);
    assert.equal(state.mods[1].status, "active");
    assert.deepEqual(
      calls
        .filter(({ tool }) => tool === "set_mod_enabled")
        .map(({ args }) => args.id),
      ["rail-pins"],
    );

    // A failed request and failed status read must not present cached health as live.
    disconnected = true;
    await page.locator("#refresh").click();
    await page
      .locator("#health-title")
      .filter({ hasText: "Status could not be refreshed" })
      .waitFor();
    await page
      .getByRole("button", { name: "View diagnostics", exact: true })
      .click();
    assert.equal(await page.locator("#host-health").isVisible(), false);
    assert.equal(await page.locator("#capabilities").isVisible(), false);
    assert.match(
      await page.locator("#healthy").textContent(),
      /could not be checked/,
    );
    disconnected = false;
    state.capabilities = ["app.ui"];
    await page.locator("#refresh").click();
    await page
      .locator("#host-title")
      .filter({ hasText: "Connected to ChatGPT" })
      .waitFor();
    assert.equal(await page.locator("#health-notice").isVisible(), false);

    // Exercise the actual failure notice in both themes and narrow layouts.
    state.capabilities = [];
    Object.assign(state.mods[0], { enabled: true, status: "blocked" });
    await page.locator("#refresh").click();
    await page
      .locator("#host-title")
      .filter({ hasText: "compatibility update needed" })
      .waitFor();
    await page.getByRole("button", { name: "Library", exact: true }).click();
    const captures = path.join(tmpdir(), "mod-manager-health-ui");
    await mkdir(captures, { recursive: true });
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      for (const width of [320, 760, 1200]) {
        await page.setViewportSize({ width, height: 820 });
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        );
        const notice = await page.locator("#health-notice").boundingBox();
        const button = await page.locator("#view-diagnostics").boundingBox();
        assert.ok(
          button.x >= notice.x &&
            button.x + button.width <= notice.x + notice.width,
        );
        await page.screenshot({
          path: path.join(captures, `${colorScheme}-${width}.png`),
        });
      }
    }
    assert.deepEqual(errors, []);
  },
);
