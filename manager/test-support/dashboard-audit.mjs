import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import metadata from "../plugin.json" with { type: "json" };
import { iconSvg, managerIcon } from "../ui/icons.mjs";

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
  // Each rail destination retains its own history, including installed details.
  await page
    .locator(".sidebar-item")
    .getByText("Plugins", { exact: true })
    .click();
  await page
    .getByRole("button", { name: /^Install / })
    .first()
    .waitFor({ timeout: 45000 });
  const pluginsHeading = page.getByRole("heading", {
    name: "Plugins",
    exact: true,
  });
  await pluginsHeading.click({ trial: true });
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
        plugins: sample(
          [...document.querySelectorAll("h1")].find(
            (el) => el.textContent === "Plugins" && el.getClientRects().length,
          ),
        ),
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
  comparison.managerExplore = await page
    .locator("[data-explore-row]")
    .filter({ hasText: "Mod Manager" })
    .evaluate((row) => ({
      svg: row.querySelector("svg")?.outerHTML,
      source: row.querySelector("svg image")?.getAttribute("href"),
      images: [...row.querySelectorAll("img")].map((image) => ({
        src: image.getAttribute("src"),
        width: image.width,
        height: image.height,
      })),
    }));
  assert.ok(
    comparison.managerExplore.source?.startsWith("data:image/svg+xml;base64,"),
    "Explore should use the manager's advertised icon.",
  );
  const brandSource = Buffer.from(
    comparison.managerExplore.source.split(",")[1],
    "base64",
  ).toString("utf8");
  assert.equal(
    brandSource,
    iconSvg(managerIcon, 24).replaceAll("currentColor", "#000000"),
    "Explore must display the selected mark with opaque native recoloring.",
  );
  await page
    .locator("[data-explore-row]")
    .getByText("Mod Manager", { exact: true })
    .click();
  await page.locator('webview[title="Mod Manager"]').waitFor();
  const guest = await openGuest();
  try {
    const navigation = page.locator("[data-mod-manager-navigation]");
    await navigation.waitFor();
    const until = async (check) => {
      const end = Date.now() + 10000;
      while (!(await check())) {
        assert.ok(Date.now() < end, "Dashboard navigation did not settle.");
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    };
    await until(() =>
      guest.inspect(() =>
        document.documentElement.hasAttribute("data-native-navigation"),
      ),
    );
    const navigate = async (name, title) => {
      await navigation.getByText(name, { exact: true }).click();
      await until(
        async () =>
          (await guest.text("#page-title")) === title &&
          (await guest.inspect(
            () => document.querySelector("#details").hidden,
          )),
      );
    };
    await navigate("Library", "Mods");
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
    const titleTop = await guest.inspect(
      () => document.querySelector("#page-title").getBoundingClientRect().top,
    );
    assert.ok(
      Math.abs(
        comparison.guestBounds.y +
          titleTop -
          comparison.headings.plugins.rect.top,
      ) <= 1,
      `The content heading must align with native Plugins: manager ${comparison.guestBounds.y + titleTop}, Plugins ${comparison.headings.plugins.rect.top}.`,
    );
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
    const managerRow = await navigation
      .locator(".sidebar-item")
      .last()
      .evaluate((el) => ({
        rect: el.getBoundingClientRect().toJSON(),
        css: Object.fromEntries(
          ["fontSize", "fontWeight", "lineHeight"].map((key) => [
            key,
            getComputedStyle(el.querySelector(".text-fade-truncate"))[key],
          ]),
        ),
      }));
    comparison.managerNativeRow = managerRow;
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
    const installedRows = navigation.locator(".sidebar-item");
    const totalRows = await installedRows.count();
    const lastName = await installedRows.last().innerText();
    await navigation
      .getByRole("button", { name: "Search installed mods" })
      .click();
    const installedSearch = navigation.locator("input");
    await installedSearch.fill(lastName);
    await until(async () => (await installedRows.count()) === 3);
    assert.equal(await installedRows.last().innerText(), lastName);
    await installedSearch.fill("No matching development mod");
    await until(async () => (await installedRows.count()) === 2);
    await installedSearch.press("Escape");
    await until(async () => (await installedRows.count()) === totalRows);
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
    await navigate("Diagnostics", "Diagnostics");
    await navigate("Library", "Mods");
    assert.equal(await guest.text("#dashboard-status"), "");
    assert.ok(
      await guest.count("#installed-mods button"),
      "Development fixtures must appear in the installed panel.",
    );
    await navigation.locator(".sidebar-item").last().click();
    await until(() =>
      guest.inspect(() => !document.querySelector("#details").hidden),
    );
    await writeFile(
      path.join(output, "installed-mod-details.png"),
      await guest.screenshot(),
    );
    await guest.click("#close");
    await until(() =>
      guest.inspect(() => document.querySelector("#details").hidden),
    );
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
    await until(() =>
      guest.inspect(() => !document.querySelector("#details").hidden),
    );
    await writeFile(
      path.join(output, "manager-details.png"),
      await guest.screenshot(),
    );
    await guest.click("#close");
    await until(() =>
      guest.inspect(() => document.querySelector("#details").hidden),
    );
    await guest.click("#mods .row-action");
    await until(() =>
      guest.inspect(
        () =>
          !document.querySelector("#preferences").hidden &&
          !document.querySelector("#details").hidden,
      ),
    );
    await writeFile(
      path.join(output, "mod-settings.png"),
      await guest.screenshot(),
    );
    await guest.click("#close");
    await until(() =>
      guest.inspect(() => document.querySelector("#details").hidden),
    );
    await navigate("Library", "Mods");
    await writeFile(
      path.join(output, "manager-installed.png"),
      await guest.screenshot(),
    );
    await navigate("Diagnostics", "Diagnostics");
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
    await until(
      async () => (await guest.text("#page-title")) === "Manager settings",
    );
    await writeFile(
      path.join(output, "manager-settings.png"),
      await guest.screenshot(),
    );
    await writeFile(
      path.join(output, "report.json"),
      JSON.stringify({ native, manager }, null, 2) + "\n",
    );
    await navigate("Library", "Mods");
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
