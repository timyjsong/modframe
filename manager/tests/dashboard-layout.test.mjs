import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import path from "node:path";
import { tmpdir } from "node:os";
import { dashboardScript } from "../test-support/dashboard-script.mjs";

test(
  "dashboard layout, focus and detail pages survive themes, narrow windows and long mod metadata",
  { timeout: 60000 },
  async (t) => {
    const browser = await chromium.launch({
      channel: process.env.DESKTOP_MODS_BROWSER || "msedge",
      headless: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const mod = (id, name, status, description) => ({
      id,
      name,
      status,
      description,
      version: "1.0.0",
      installed: status !== "available",
      enabled: status !== "disabled",
      settings: {},
      settingsSchema: {},
    });
    const state = {
      version: "test",
      apiVersion: 1,
      canUninstallManager: true,
      capabilities: ["app.ui"],
      issues: [],
      mods: [
        mod(
          "rail-pins",
          "Rail Pins",
          "active",
          "Keep chats within reach in a separate section of the native rail. Drag a chat onto the rail to pin it; drag a pin away to remove it.",
        ),
        mod(
          "available",
          "Workspace Notes",
          "available",
          "Keep a small set of notes alongside your work.",
        ),
        mod(
          "long",
          "A very long mod name that needs to wrap inside its own row",
          "error",
          "LongUnbrokenDescription".repeat(12),
        ),
      ],
    };
    state.mods[0].settingsSchema = {
      label: {
        type: "text",
        label: "A longer setting label",
        description:
          "Text fields and descriptions must fit inside the settings page.",
      },
      category: {
        type: "select",
        label: "Category",
        options: [
          "Default",
          "A longer option used to check the settings layout",
        ],
      },
      enabled: { type: "boolean", label: "Show additional information" },
    };
    state.mods[0].settings = {
      label: "Example",
      category: "Default",
      enabled: true,
    };
    state.mods[2].error =
      "This mod needs attention. " + "LongDiagnosticValue".repeat(12);
    let releaseRefresh,
      signalRefresh,
      refreshFailure = false;
    const refreshStarted = new Promise((resolve) => {
      signalRefresh = resolve;
    });
    await page.exposeFunction("managerRequest", async (tool, args) => {
      if (tool === "refresh_library") {
        if (refreshFailure) throw Error("Library refresh failed.");
        signalRefresh();
        await new Promise((resolve) => {
          releaseRefresh = resolve;
        });
      }
      if (tool === "install_mod")
        Object.assign(
          state.mods.find((mod) => mod.id === args.id),
          { installed: true, enabled: true, status: "active" },
        );
      if (tool === "uninstall_mod")
        Object.assign(
          state.mods.find((mod) => mod.id === args.id),
          {
            installed: false,
            enabled: false,
            status: "available",
          },
        );
      return structuredClone(state);
    });
    await page.setContent(
      await readFile(new URL("../ui/index.html", import.meta.url), "utf8"),
    );
    const script = await dashboardScript();
    await page.addScriptTag({
      content: script + "\ndashboard(window.managerRequest).load();",
    });
    await page.locator("#mods .entry").first().waitFor();
    const navigate = async (name) => {
      const button = page.getByRole("button", { name, exact: true });
      if (!(await button.isVisible()))
        await page.locator("#sidebar-toggle").click();
      await button.click();
    };
    assert.equal(await page.locator("#installed-mods li").count(), 2);
    await page.locator("#installed-search-toggle").click();
    await page
      .getByRole("searchbox", { name: "Search installed mods", exact: true })
      .fill("rail");
    assert.equal(await page.locator("#installed-mods li").count(), 1);
    assert.equal(
      await page.locator("#mods li").count(),
      3,
      "Installed search must not filter the catalog.",
    );
    await page
      .getByRole("searchbox", { name: "Search installed mods", exact: true })
      .fill("missing");
    assert.equal(await page.locator("#installed-mods li").count(), 0);
    assert.equal(
      await page.locator("#installed-empty").textContent(),
      "No matching installed mods.",
    );
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#installed-mods li").count(), 2);
    assert.equal(
      await page
        .locator("#installed-search-toggle")
        .getAttribute("aria-expanded"),
      "false",
    );
    assert.equal(
      await page
        .locator("#installed-search-toggle")
        .evaluate((el) => el === document.activeElement),
      true,
    );
    assert.equal(
      await page
        .locator('#mods [data-mod-id="rail-pins"] .mod-status')
        .isVisible(),
      false,
    );
    assert.equal(
      await page.locator('#mods [data-mod-id="long"] .mod-status').isVisible(),
      true,
      "A compact catalog must still show failures.",
    );
    assert.equal(
      await page.locator("#refresh").evaluate((el) => !!el.closest("nav")),
      false,
    );
    assert.equal(
      await page
        .locator("#refresh")
        .textContent()
        .then((text) => text.trim()),
      "",
    );
    await page
      .getByRole("button", { name: "Open Rail Pins details", exact: true })
      .click();
    assert.equal(await page.locator("#mod-name").textContent(), "Rail Pins");
    await page
      .getByRole("button", { name: "Back to mods", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("aria-label") ===
        "Open Rail Pins details",
    );
    await page.locator("#refresh").click();
    await refreshStarted;
    assert.equal(
      await page.locator("#refresh").getAttribute("aria-busy"),
      "true",
    );
    assert.equal(await page.locator("#refresh").isDisabled(), true);
    releaseRefresh();
    await page
      .locator("#dashboard-status")
      .filter({ hasText: "Library refreshed." })
      .waitFor();
    assert.equal(
      await page.locator("#refresh").getAttribute("aria-busy"),
      "false",
    );
    refreshFailure = true;
    await page.locator("#refresh").click();
    await page
      .locator("#dashboard-status")
      .filter({ hasText: "Library refresh failed." })
      .waitFor();
    assert.equal(await page.locator("#refresh").isDisabled(), false);
    assert.equal(
      await page.locator("#refresh").getAttribute("aria-busy"),
      "false",
    );
    assert.equal(await page.locator("#installed-mods li").count(), 2);
    const output = path.join(tmpdir(), "mod-manager-dashboard-audit");
    await mkdir(output, { recursive: true });
    const noOverflow = async () =>
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        "The page must fit horizontally.",
      );
    for (const colorScheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme });
      for (const width of [320, 580, 760, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await noOverflow();
        assert.equal(
          await page
            .locator("main")
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
          true,
          "The content panel must fit beside the sidebar.",
        );
        const rows = await page.locator("#mods li").evaluateAll((rows) =>
          rows.map((row) => {
            const rect = (selector) =>
              row.querySelector(selector).getBoundingClientRect().toJSON();
            return {
              entry: rect(".entry"),
              icon: rect(".icon"),
              text: rect(".text"),
              action: rect(".row-action"),
              glyph: rect(".row-action svg"),
            };
          }),
        );
        for (const { entry, icon, text, action, glyph } of rows) {
          assert.ok(
            icon.left - entry.left >= 8 && entry.right - text.right >= 8,
            "Hover surface needs padding around its contents.",
          );
          assert.ok(
            entry.right <= action.left,
            "Row details and action must not overlap.",
          );
          assert.ok(
            Math.abs(action.x + action.width / 2 - glyph.x - glyph.width / 2) <
              1,
            "Action glyph must be horizontally centered.",
          );
          assert.ok(
            Math.abs(
              action.y + action.height / 2 - glyph.y - glyph.height / 2,
            ) < 1,
            "Action glyph must be vertically centered.",
          );
          assert.ok(
            Math.abs(icon.y + icon.height / 2 - action.y - action.height / 2) <
              1,
            "Row icon and action must share a center line.",
          );
        }
        await page.locator("#mods .entry").first().hover();
        if ([320, 1280].includes(width))
          await page.screenshot({
            path: path.join(output, `library-${colorScheme}-${width}.png`),
          });
      }
    }
    await page.setViewportSize({ width: 320, height: 400 });
    await page
      .getByRole("button", { name: "Manage Rail Pins", exact: true })
      .click();
    await noOverflow();
    assert.equal(
      await page
        .locator("#details")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
    );
    await page.getByLabel("Category", { exact: true }).focus();
    assert.equal(
      await page
        .getByLabel("Category", { exact: true })
        .evaluate((el) => getComputedStyle(el).outlineStyle !== "none"),
      true,
    );
    await page
      .getByRole("button", { name: "Back to mods", exact: true })
      .focus();
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() =>
        document.querySelector("#details").contains(document.activeElement),
      ),
      true,
    );
    await page
      .getByRole("button", { name: "Back to mods", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", { name: "Manage Rail Pins", exact: true })
        .evaluate((el) => el === document.activeElement),
      true,
    );
    await page
      .getByRole("button", { name: "Install Workspace Notes", exact: true })
      .click();
    await page.getByRole("button", { name: "Install", exact: true }).click();
    await page
      .locator("#dialog-status")
      .filter({ hasText: "Installed." })
      .waitFor();
    assert.equal(await page.locator("#installed-mods li").count(), 3);
    await page
      .getByRole("button", { name: "Back to mods", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("aria-label") ===
        "Manage Workspace Notes",
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Manage Workspace Notes", exact: true })
        .evaluate((el) => el === document.activeElement),
      true,
      "After a refreshed catalog, closing details must return keyboard focus to the invoking row.",
    );
    await navigate("Installed");
    await page
      .getByRole("button", {
        name: "View Workspace Notes details",
        exact: true,
      })
      .click();
    await page.getByRole("button", { name: "Uninstall", exact: true }).click();
    await page
      .locator("#dialog-status")
      .filter({ hasText: "Uninstalled." })
      .waitFor();
    assert.equal(await page.locator("#installed-mods li").count(), 2);
    await page
      .getByRole("button", { name: "Back to mods", exact: true })
      .click();
    await page.waitForFunction(
      () => document.activeElement?.id === "sidebar-toggle",
    );
    await navigate("Diagnostics");
    assert.equal(
      await page.getByRole("searchbox", { name: "Search mods" }).isVisible(),
      false,
    );
    await noOverflow();
    await page
      .getByRole("button", { name: "Manager settings", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: "Uninstall Mod Manager and all mods",
        exact: true,
      })
      .click();
    await noOverflow();
    assert.equal(
      await page
        .locator("#confirm-removal")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
    );
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await navigate("Library");
    await page
      .getByRole("searchbox", { name: "Search mods" })
      .fill("no matches");
    assert.equal(await page.locator("#mods li").count(), 0);
    assert.equal(
      await page.locator("#installed-mods li").count(),
      2,
      "Catalog search must not hide installed sidebar items.",
    );
    assert.equal(
      await page.locator("#empty").textContent(),
      "No matching mods.",
    );
    await page.getByRole("searchbox", { name: "Search mods" }).fill("");
    assert.equal(await page.locator("#mods li").count(), 3);
    assert.deepEqual(errors, []);
  },
);
