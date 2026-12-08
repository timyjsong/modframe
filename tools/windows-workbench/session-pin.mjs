import assert from "node:assert/strict";

// These are disposable fixtures in the signed-in development profile.
// Only the user-visible native controls are used to open the destination.
export async function verifySessionPin(
  page,
  {
    remote = false,
    title = remote ? "Rail Pins remote example" : "Rail Pins panel example",
  } = {},
) {
  const rows = page.locator("[data-app-action-sidebar-thread-row]");
  const row = (name) =>
    rows.and(page.getByRole("group", { name, exact: true }));
  const pin = page.locator("[data-app-navigation-rail]").getByRole("button", {
    name: title,
    exact: true,
  });
  await pin.waitFor({ state: "visible", timeout: 20000 });
  const destination = await pin.getAttribute("data-rail-pin");
  const candidates = await row(title).evaluateAll((rows) =>
    rows.map((row) => ({
      targetId: row.dataset.appActionSidebarThreadId,
      hostId: row.dataset.appActionSidebarThreadHostId,
    })),
  );
  // The sidebar prefixes Codex thread IDs with "local:" even on SSH hosts.
  const target = candidates.find(
    ({ targetId, hostId }) =>
      targetId?.startsWith("local:") &&
      hostId &&
      (hostId !== "local") === remote &&
      destination === JSON.stringify(["local", hostId, targetId]),
  );
  assert.ok(target, "The pinned fixture must match a sidebar thread and host.");
  await verifyPinNavigation(page, pin, { title, ...target });
}

export async function verifyPinNavigation(
  page,
  pin,
  { title, targetId, hostId, fromHome = false },
) {
  const control = "Rail Pins navigation control";
  const other = page
    .locator("[data-app-action-sidebar-thread-row]")
    .and(page.getByRole("group", { name: control, exact: true }))
    .first();
  const active = (name, id, host) =>
    page.waitForFunction(
      ({ name, id, host }) => {
        const rows = document.querySelectorAll(
          '[data-app-action-sidebar-thread-active="true"]',
        );
        return [...rows].some(
          (row) =>
            row.getAttribute("aria-label") === name &&
            (!id || row.dataset.appActionSidebarThreadId === id) &&
            (!host || row.dataset.appActionSidebarThreadHostId === host),
        );
      },
      { name, id, host },
      { timeout: 30000 },
    );

  for (let i = 0; i < 2; i++) {
    if (fromHome) {
      await page
        .locator(
          '[data-app-navigation-rail] button[data-sidebar-destination^="builtin:"]',
        )
        .first()
        .click();
      await page.waitForFunction(
        () =>
          !document.querySelector(
            '[data-app-action-sidebar-thread-active="true"]',
          ),
      );
    } else {
      await other
        .locator("[data-thread-title]")
        .evaluate((title) => title.closest("button").click());
      await active(control);
    }
    await pin.scrollIntoViewIfNeeded();
    const box = await pin.boundingBox();
    assert.ok(box, "The native rail button is not visible.");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    assert.ok(
      await pin.evaluate(
        (el, point) => el.contains(document.elementFromPoint(point.x, point.y)),
        {
          x,
          y,
        },
      ),
      "Rail button is obscured.",
    );
    await page.mouse.click(x, y);
    try {
      await active(title, targetId, hostId);
    } catch (error) {
      console.log(
        await page.evaluate(
          ({ title, targetId, hostId }) => ({
            expectedRowPresent: [
              ...document.querySelectorAll(
                "[data-app-action-sidebar-thread-row]",
              ),
            ].some(
              (row) =>
                row.dataset.appActionSidebarThreadId === targetId &&
                row.dataset.appActionSidebarThreadHostId === hostId,
            ),
            activeRowCount: document.querySelectorAll(
              '[data-app-action-sidebar-thread-active="true"]',
            ).length,
            pinSelected: [...document.querySelectorAll("[data-rail-pin]")]
              .find((el) => el.getAttribute("aria-label") === title)
              ?.getAttribute("aria-current"),
          }),
          { title, targetId, hostId },
        ),
      );
      if (process.env.LOCALAPPDATA)
        await page.screenshot({
          path:
            process.env.LOCALAPPDATA +
            "/CodexDesktopMods/Development/diagnostics/navigation-failure.png",
        });
      throw error;
    }
    await page.waitForFunction(
      (title) =>
        [...document.querySelectorAll("webview")].every(
          (view) => view.title !== title || view.getClientRects().length === 0,
        ),
      title,
      { timeout: 10000 },
    );
  }
  console.log("Both rail clicks opened the expected chat on its owning host.");
}

export async function verifyPinHomeDestination(
  page,
  pin,
  { targetId, hostId },
) {
  const rail = page.locator("[data-app-navigation-rail]");
  const home = rail.locator('[data-sidebar-destination="builtin:home"]');
  const sidebar = page.getByRole("button", { name: /^(Show|Hide) sidebar$/ });
  const expanded =
    (await sidebar.getAttribute("aria-label")) === "Hide sidebar";
  try {
    for (const collapsed of [false, true]) {
      const label = collapsed ? "Show sidebar" : "Hide sidebar";
      if ((await sidebar.getAttribute("aria-label")) !== label)
        await sidebar.click();
      await page.getByRole("button", { name: label, exact: true }).waitFor();
      for (const destination of ["builtin:customize", "builtin:space"]) {
        const button = rail.locator(
          `[data-sidebar-destination="${destination}"]`,
        );
        await button.click();
        await page.waitForFunction(
          (destination) =>
            document.querySelector(
              `[data-sidebar-destination="${destination}"][aria-current="page"]`,
            ),
          destination,
        );
        await pin.click();
        await page.waitForFunction(
          () =>
            document.querySelector(
              '[data-sidebar-destination="builtin:home"][aria-current="page"]',
            ),
          null,
          { timeout: 5000 },
        );
        assert.notEqual(await button.getAttribute("aria-current"), "page");
        await page.waitForFunction(
          ({ targetId, hostId }) =>
            [
              ...document.querySelectorAll(
                '[data-app-action-sidebar-thread-active="true"]',
              ),
            ].some(
              (row) =>
                row.dataset.appActionSidebarThreadId === targetId &&
                row.dataset.appActionSidebarThreadHostId === hostId,
            ),
          { targetId, hostId },
        );
        assert.equal(
          await sidebar.getAttribute("aria-label"),
          label,
          "Opening a pin must preserve the sidebar preference.",
        );
        await button.click();
        assert.notEqual(await home.getAttribute("aria-current"), "page");
        if (destination === "builtin:customize" && !collapsed)
          await page
            .getByRole("button", { name: "Search installed plugins" })
            .waitFor();
        await pin.click();
        await page.waitForFunction(() =>
          document.querySelector(
            '[data-sidebar-destination="builtin:home"][aria-current="page"]',
          ),
        );
      }
    }
    await rail.getByRole("button", { name: /^(Explore|Your stuff)$/ }).click();
    await page
      .locator("[data-explore-row]")
      .getByText("Mod Manager", { exact: true })
      .click();
    const manager = page.locator('webview[title="Mod Manager"]');
    await manager.waitFor({ state: "visible" });
    await pin.click();
    await manager.waitFor({ state: "hidden" });
    await page.waitForFunction(() =>
      document.querySelector(
        '[data-sidebar-destination="builtin:home"][aria-current="page"]',
      ),
    );

    // The Home history must remain native, including its Back/Forward controls.
    await home.click();
    await page.waitForFunction(
      () => !document.querySelector('[data-rail-pin][aria-current="page"]'),
    );
    await pin.click();
    await pin.and(page.locator('[aria-current="page"]')).waitFor();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.waitForFunction(
      () => !document.querySelector('[data-rail-pin][aria-current="page"]'),
    );
    assert.equal(await home.getAttribute("aria-current"), "page");
    await page.getByRole("button", { name: "Forward", exact: true }).click();
    await pin.and(page.locator('[aria-current="page"]')).waitFor();
    assert.equal(await home.getAttribute("aria-current"), "page");
    await verifyExploreAfterPins(page, pin);
  } finally {
    const label = expanded ? "Hide sidebar" : "Show sidebar";
    if ((await sidebar.getAttribute("aria-label")) !== label)
      await sidebar.click();
  }
  console.log(
    "Pins opened under Home from Plugins, Space and Mod Manager; sidebar preferences and Home Back/Forward passed.",
  );
}

// Check the requested page itself on the first click. A selected rail icon can
// disagree with the destination's saved history after route-only navigation.
export async function verifyExploreAfterPins(page, pin) {
  const rail = page.locator("[data-app-navigation-rail]");
  const home = rail.locator('[data-sidebar-destination="builtin:home"]');
  const plugins = rail.locator(
    '[data-sidebar-destination="builtin:customize"]',
  );
  await home.click();
  const show = page.getByRole("button", { name: "Show sidebar", exact: true });
  if (await show.isVisible()) await show.click();
  for (let cycle = 0; cycle < 3; cycle++) {
    await rail.getByRole("button", { name: /^(Explore|Your stuff)$/ }).click();
    await page
      .locator("[data-explore-row]")
      .getByText("Mod Manager", { exact: true })
      .click();
    await page
      .locator('webview[title="Mod Manager"]')
      .waitFor({ state: "visible" });
    for (let click = 0; click < 3; click++) {
      await pin.click();
      await pin.and(page.locator('[aria-current="page"]')).waitFor();
    }
    await plugins.click();
    await page
      .getByRole("button", { name: "Search installed plugins" })
      .waitFor({ timeout: 5000 });
    assert.notEqual(
      await pin.getAttribute("aria-current"),
      "page",
      "The first Plugins click must display Plugins, not a retained chat.",
    );
  }
  await pin.click();
  await pin.and(page.locator('[aria-current="page"]')).waitFor();
  console.log(
    "First-click Plugins navigation passed after repeated pins and Mod Manager visits.",
  );
}
