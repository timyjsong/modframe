import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import metadata from "../plugin.json" with { type: "json" };

// Capture only the owned, headless development app. Keep native screenshots
// and host markup outside the repository because they can contain account data.
export async function auditDashboard(page, openGuest, output) {
  await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 860 });
  const rail = page.locator("[data-app-navigation-rail]");
  await rail.locator('[data-sidebar-destination="builtin:customize"]').click();
  await page
    .getByRole("button", { name: "Search installed plugins" })
    .waitFor();
  await page
    .getByRole("button", { name: /^Install / })
    .first()
    .waitFor({ timeout: 45000 });
  await page.screenshot({ path: path.join(output, "native-plugins.png") });
  const comparison = await page.evaluate(() => {
    const sample = (el) => {
      const css = getComputedStyle(el);
      return {
        tag: el.tagName,
        role: el.getAttribute("role"),
        class: el.className,
        rect: el.getBoundingClientRect().toJSON(),
        css: Object.fromEntries(
          [
            "fontFamily",
            "fontSize",
            "fontWeight",
            "lineHeight",
            "letterSpacing",
            "color",
            "backgroundColor",
            "backgroundImage",
            "padding",
            "margin",
            "gap",
            "border",
            "borderRadius",
            "height",
            "width",
            "overflow",
          ].map((key) => [key, css[key]]),
        ),
      };
    };
    const ancestors = (el) => {
      const result = [];
      for (let i = 0; el && i < 8; i++, el = el.parentElement)
        result.push(sample(el));
      return result;
    };
    const text = (value) =>
      [...document.querySelectorAll("*")]
        .filter(
          (el) =>
            el.childElementCount === 0 &&
            el.textContent.trim() === value &&
            el.getClientRects().length,
        )
        .map(ancestors);
    const search = document.querySelector(
      '[aria-label="Search installed plugins"]',
    );
    const install = [...document.querySelectorAll("button")].find(
      (el) =>
        el.getAttribute("aria-label")?.startsWith("Install ") &&
        el.getClientRects().length,
    );
    return {
      sidebar: ancestors(search),
      headings: {
        customize: text("Customize"),
        installed: text("Installed"),
        plugins: text("Plugins"),
      },
      installedRow: text("mod-manager"),
      catalogRow: ancestors(install),
      tokens: Object.fromEntries(
        [...getComputedStyle(document.documentElement)]
          .filter((key) =>
            /^--(color|font|height-token|spacing-nav|padding-row)/.test(key),
          )
          .map((key) => [
            key,
            getComputedStyle(document.documentElement).getPropertyValue(key),
          ]),
      ),
    };
  });
  const native = await page.evaluate(() => {
    const scope = document.body;
    return Array.from(scope.querySelectorAll("button,[role=button],a"))
      .filter((el) => el.getClientRects().length)
      .map((el) => ({
        label: el.getAttribute("aria-label") || el.textContent.slice(0, 60),
        css: [
          "fontFamily",
          "fontSize",
          "lineHeight",
          "padding",
          "gap",
          "borderRadius",
          "height",
          "width",
        ].map((key) => [key, getComputedStyle(el)[key]]),
        svg: el.querySelector("svg")?.outerHTML,
      }));
  });
  await page.getByRole("button", { name: "Search installed plugins" }).click();
  await page.screenshot({
    path: path.join(output, "native-installed-search.png"),
  });
  comparison.search = await page.locator("input").evaluateAll((items) =>
    items
      .filter((el) => el.getClientRects().length)
      .map((el) => ({
        label: el.getAttribute("aria-label"),
        placeholder: el.placeholder,
        rect: el.getBoundingClientRect().toJSON(),
      })),
  );
  await page.keyboard.press("Escape");
  await page.getByText("mod-manager", { exact: true }).click();
  await page.getByText(metadata.description, { exact: true }).waitFor();
  await page.screenshot({
    path: path.join(output, "native-installed-details.png"),
  });
  await rail.getByRole("button", { name: /^(Explore|Your stuff)$/i }).click();
  await page
    .locator("[data-explore-row]")
    .getByText("Mod Manager", { exact: true })
    .click();
  await page.locator('webview[title="Mod Manager"]').waitFor();
  const guest = await openGuest();
  try {
    const viewport = await page
      .locator('webview[title="Mod Manager"]')
      .boundingBox();
    await guest.viewport(
      Math.floor(viewport.width),
      Math.floor(viewport.height),
    );
    await page.screenshot({ path: path.join(output, "manager-full.png") });
    comparison.guestBounds = await page
      .locator('webview[title="Mod Manager"]')
      .boundingBox();
    comparison.manager = await guest.inspect(() => {
      const selectors = [
        "html",
        "body",
        ".workspace",
        ".sidebar",
        ".sidebar-title",
        "#library",
        ".sidebar h2",
        "#installed",
        "#installed-mods button",
        "#installed-mods .installed-name",
        "main",
        "header",
        "#page-title",
        "#page-description",
        ".toolbar",
        "#heading",
        "#mods .entry",
        "#mods .icon",
        "#mods .name",
        "#mods .mod-description",
      ];
      return selectors.map((selector) => {
        const el = document.querySelector(selector),
          css = getComputedStyle(el);
        return {
          selector,
          rect: el.getBoundingClientRect().toJSON(),
          css: Object.fromEntries(
            [
              "fontFamily",
              "fontSize",
              "fontWeight",
              "lineHeight",
              "letterSpacing",
              "color",
              "backgroundColor",
              "backgroundImage",
              "padding",
              "margin",
              "gap",
              "border",
              "borderRadius",
              "height",
              "width",
              "overflow",
            ].map((key) => [key, css[key]]),
          ),
        };
      });
    });
    await writeFile(
      path.join(output, "comparison.json"),
      JSON.stringify(comparison, null, 2),
    );
    const installedRow = comparison.installedRow[0];
    const managerRow = comparison.manager.find(
      (item) => item.selector === "#installed-mods button",
    );
    assert.equal(
      managerRow.rect.height,
      installedRow[2].rect.height,
      "Installed row height must match native Plugins.",
    );
    for (const property of ["fontSize", "fontWeight", "lineHeight"])
      assert.equal(
        managerRow.css[property],
        installedRow[0].css[property],
        "Installed row " + property + " must match native Plugins.",
      );
    comparison.frames = await guest.inspect(() => {
      const frame = window.frameElement;
      return {
        innerWidth,
        innerHeight,
        root: document.documentElement.getBoundingClientRect().toJSON(),
        frame: frame
          ? {
              tag: frame.tagName,
              style: frame.getAttribute("style"),
              rect: frame.getBoundingClientRect().toJSON(),
            }
          : null,
      };
    });
    await writeFile(
      path.join(output, "comparison.json"),
      JSON.stringify(comparison, null, 2),
    );
    assert.ok(
      (await guest.text("#doctor-summary")).startsWith(
        `Mod Manager ${metadata.version} ·`,
      ),
      "The native guest must load the current build.",
    );
    await guest.click("#refresh");
    await guest.click("#search");
    assert.equal(await guest.text("#dashboard-status"), "Library refreshed.");
    assert.equal(await guest.attribute("#refresh", "aria-busy"), "false");
    await guest.click("#library");
    assert.equal(await guest.text("#dashboard-status"), "");
    assert.ok(
      await guest.count("#installed-mods button"),
      "Development fixtures must appear in the installed panel.",
    );
    await guest.click("#installed-mods button");
    await writeFile(
      path.join(output, "installed-mod-details.png"),
      await guest.screenshot(),
    );
    await guest.click("#close");
    await guest.hover("#mods .entry");
    await writeFile(
      path.join(output, "manager-library.png"),
      await guest.screenshot(),
    );
    const manager = await guest.inspect(() => ({
      viewport: { width: innerWidth, height: innerHeight },
      fonts: [...document.querySelectorAll("h1,p,.entry,.row-action")].map(
        (el) => ({
          selector: el.className || el.tagName,
          font: getComputedStyle(el).font,
          fontSans: getComputedStyle(el).getPropertyValue("--font-sans"),
        }),
      ),
      rows: [...document.querySelectorAll("#mods li")].map((el) =>
        [...el.querySelectorAll(".entry,.icon,.text,.row-action")].map(
          (child) => ({
            selector: child.className,
            rect: child.getBoundingClientRect().toJSON(),
          }),
        ),
      ),
    }));
    for (const row of manager.rows) {
      const bounds = Object.fromEntries(
        row.map((item) => [item.selector, item.rect]),
      );
      assert.ok(bounds.icon.left - bounds.entry.left >= 8);
      assert.ok(bounds.entry.right - bounds.text.right >= 8);
      assert.ok(bounds.entry.right <= bounds["row-action"].left);
      assert.ok(
        Math.abs(
          bounds.icon.y +
            bounds.icon.height / 2 -
            bounds["row-action"].y -
            bounds["row-action"].height / 2,
        ) < 1,
      );
    }
    await guest.hover("#mods .row-action");
    await writeFile(
      path.join(output, "manager-action.png"),
      await guest.screenshot(),
    );
    await guest.click("#mods .entry");
    await writeFile(
      path.join(output, "manager-details.png"),
      await guest.screenshot(),
    );
    await guest.click("#close");
    await guest.click("#mods .row-action");
    await writeFile(
      path.join(output, "mod-settings.png"),
      await guest.screenshot(),
    );
    await guest.click("#close");
    await guest.click("#installed");
    await writeFile(
      path.join(output, "manager-installed.png"),
      await guest.screenshot(),
    );
    await guest.click("#diagnostics");
    const connectionHealth = await guest.inspect(() => ({
      title: document.querySelector("#host-title").textContent,
      testedBuild: document.querySelector("#host-build").textContent,
      noticeHidden: document.querySelector("#health-notice").hidden,
    }));
    assert.equal(connectionHealth.title, "Connected to ChatGPT");
    assert.match(connectionHealth.testedBuild, /Tested ChatGPT Windows build:/);
    assert.equal(connectionHealth.noticeHidden, true);
    await writeFile(
      path.join(output, "manager-diagnostics.png"),
      await guest.screenshot(),
    );
    await guest.click("#manager-settings");
    await writeFile(
      path.join(output, "manager-settings.png"),
      await guest.screenshot(),
    );
    await writeFile(
      path.join(output, "report.json"),
      JSON.stringify({ native, manager }, null, 2) + "\n",
    );
    await page.setViewportSize({ width: 620, height: 720 });
    const bounds = await page
      .locator('webview[title="Mod Manager"]')
      .boundingBox();
    // The guest is a separate CDP target: resizing the host target alone can
    // crop its surface without updating the guest's layout viewport.
    await guest.viewport(Math.floor(bounds.width), Math.floor(bounds.height));
    if (
      await guest.inspect(
        () =>
          !!document.querySelector("#sidebar-toggle")?.getClientRects().length,
      )
    )
      await guest.click("#sidebar-toggle");
    await guest.click("#library");
    await guest.hover("#mods .entry");
    await writeFile(
      path.join(output, "manager-narrow.png"),
      await guest.screenshot(),
    );
    assert.equal(
      await guest.inspect(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    console.log(
      "Dashboard audit captured in the development profile: " + output,
    );
  } finally {
    guest.close();
  }
}
