import assert from "node:assert/strict";

// Run only against the headless app whose PID the native harness has verified.
// Report control state, never chat text, identifiers or application-store data.
export async function checkNativeNavigation(page, openGuest) {
  const rail = page.locator("[data-app-navigation-rail]");
  const manager = page.locator('webview[title="Mod Manager"]');
  const sidebar = page.getByRole("button", {
    name: /^(Show|Hide) sidebar$/,
  });
  const back = page.getByRole("button", { name: "Back", exact: true });
  const forward = page.getByRole("button", { name: "Forward", exact: true });
  const observations = [];
  const failures = [];

  async function home() {
    await rail.locator('[data-sidebar-destination="builtin:home"]').click();
    await manager.waitFor({ state: "hidden" });
    await sidebar.waitFor({ state: "visible" });
  }
  async function setSidebar(expanded) {
    const label = expanded ? "Hide sidebar" : "Show sidebar";
    if ((await sidebar.getAttribute("aria-label")) !== label)
      await sidebar.click();
    await page.getByRole("button", { name: label, exact: true }).waitFor();
  }
  async function capture(step) {
    const toggleVisible = await sidebar.isVisible();
    const result = {
      step,
      managerVisible: await manager.isVisible(),
      sidebarToggleVisible: toggleVisible,
      sidebarExpanded: toggleVisible
        ? (await sidebar.getAttribute("aria-label")) === "Hide sidebar"
        : null,
      backEnabled: (await back.isVisible()) && (await back.isEnabled()),
      forwardEnabled:
        (await forward.isVisible()) && (await forward.isEnabled()),
    };
    observations.push(result);
    return result;
  }
  async function openManager() {
    await rail.getByRole("button", { name: /^(Explore|Your stuff)$/ }).click();
    await page
      .locator("[data-explore-row]")
      .getByText("Mod Manager", { exact: true })
      .click();
    await manager.waitFor({ state: "visible" });
    const guest = await openGuest();
    guest.close();
  }

  await home();
  const originalExpanded =
    (await sidebar.getAttribute("aria-label")) === "Hide sidebar";
  try {
    await setSidebar(true);
    await capture("home-expanded");
    await rail
      .locator('[data-sidebar-destination="builtin:customize"]')
      .click();
    await page
      .getByRole("button", { name: "Search installed plugins" })
      .waitFor();
    const plugins = await capture("native-plugins");
    assert.ok(
      plugins.sidebarToggleVisible,
      "The native control case must expose its sidebar.",
    );

    await openManager();
    const opened = await capture("manager-from-plugins");
    // Rail destinations have separate native histories, including Plugins.
    // Record those controls without requiring a cross-destination Back entry.
    if (!opened.sidebarToggleVisible || opened.sidebarExpanded !== true)
      failures.push(
        "Opening Mod Manager hides the expanded sidebar or its native toggle.",
      );

    await home();
    const returnedExpanded = await capture("home-after-expanded-manager");
    if (!returnedExpanded.sidebarExpanded)
      failures.push(
        "Leaving Mod Manager changed the expanded sidebar preference.",
      );
    await setSidebar(false);
    await capture("home-collapsed");
    await openManager();
    const collapsed = await capture("manager-from-collapsed-home");
    if (!collapsed.sidebarToggleVisible || collapsed.sidebarExpanded !== false)
      failures.push(
        "The collapsed sidebar cannot be expanded using its native toggle on Mod Manager.",
      );
    if (collapsed.sidebarToggleVisible) {
      await setSidebar(true);
      await capture("manager-sidebar-expanded-by-user");
      assert.ok(
        await manager.isVisible(),
        "Toggling the sidebar must retain the manager page.",
      );
      await setSidebar(false);
      await capture("manager-sidebar-collapsed-by-user");
      assert.ok(
        await manager.isVisible(),
        "Collapsing the sidebar must retain the manager page.",
      );
    }
    await home();
    const returnedCollapsed = await capture("home-after-collapsed-manager");
    if (returnedCollapsed.sidebarExpanded)
      failures.push(
        "Leaving Mod Manager changed the collapsed sidebar preference.",
      );
    return { observations, failures, passed: failures.length === 0 };
  } finally {
    await home();
    await setSidebar(originalExpanded);
  }
}
