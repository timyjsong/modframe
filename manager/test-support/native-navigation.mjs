import assert from "node:assert/strict";

// Run only against the headless app whose PID the native harness has verified.
// Report control state, never chat text, identifiers or application-store data.
export async function checkNativeNavigation(
  page,
  openGuest,
  { title = "Mod Manager", probeDisplayModes = false } = {},
) {
  const rail = page.locator("[data-app-navigation-rail]");
  const view = page.locator("webview[title=" + JSON.stringify(title) + "]");
  const sidebar = page.getByRole("button", {
    name: /^(Show|Hide) sidebar$/,
  });
  const back = page.getByRole("button", { name: "Back", exact: true });
  const forward = page.getByRole("button", { name: "Forward", exact: true });
  const observations = [];
  const failures = [];
  const displayModeRequests = [];

  async function home() {
    await rail.locator('[data-sidebar-destination="builtin:home"]').click();
    await view.waitFor({ state: "hidden" });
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
      viewVisible: await view.isVisible(),
      sidebarToggleVisible: toggleVisible,
      sidebarExpanded: toggleVisible
        ? (await sidebar.getAttribute("aria-label")) === "Hide sidebar"
        : null,
      backEnabled: (await back.isVisible()) && (await back.isEnabled()),
      forwardEnabled:
        (await forward.isVisible()) && (await forward.isEnabled()),
      floatingChatButtonPresent:
        (await page
          .getByRole("button", { name: /^Restore floating chat:/ })
          .count()) > 0,
      floatingChatSurfacePresent:
        (await page.locator("[data-floating-chat-surface]").count()) > 0,
    };
    observations.push(result);
    return result;
  }
  async function openView() {
    await rail.getByRole("button", { name: /^(Explore|Your stuff)$/ }).click();
    await page
      .locator("[data-explore-row]")
      .getByText(title, { exact: true })
      .click();
    await view.waitFor({ state: "visible" });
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
    assert.ok(
      !plugins.floatingChatButtonPresent && !plugins.floatingChatSurfacePresent,
      "The native Plugins control case must not contain a floating chat.",
    );

    await openView();
    const opened = await capture("global-view-from-plugins");
    // Rail destinations have separate native histories, including Plugins.
    // Record those controls without requiring a cross-destination Back entry.
    if (!opened.sidebarToggleVisible || opened.sidebarExpanded !== true)
      failures.push(
        `Opening ${title} hides the expanded sidebar or its native toggle.`,
      );
    if (opened.floatingChatButtonPresent || opened.floatingChatSurfacePresent)
      failures.push(
        `${title} contains a host floating chat that the native Plugins page does not expose.`,
      );

    if (probeDisplayModes) {
      const guest = await openGuest();
      try {
        for (const mode of ["inline", "fullscreen"]) {
          const response = await guest.requestDisplayMode(mode);
          displayModeRequests.push({ requested: mode, response });
          await capture("display-mode-" + mode);
        }
      } finally {
        guest.close();
      }
    }

    await home();
    const returnedExpanded = await capture("home-after-expanded-global-view");
    if (!returnedExpanded.sidebarExpanded)
      failures.push(
        `Leaving ${title} changed the expanded sidebar preference.`,
      );
    await setSidebar(false);
    await capture("home-collapsed");
    await openView();
    const collapsed = await capture("global-view-from-collapsed-home");
    if (!collapsed.sidebarToggleVisible || collapsed.sidebarExpanded !== false)
      failures.push(
        `The collapsed sidebar cannot be expanded using its native toggle on ${title}.`,
      );
    if (
      collapsed.floatingChatButtonPresent ||
      collapsed.floatingChatSurfacePresent
    )
      failures.push(
        `${title} contains a host floating chat when opened from collapsed Home.`,
      );
    if (collapsed.sidebarToggleVisible) {
      await setSidebar(true);
      await capture("global-view-sidebar-expanded-by-user");
      assert.ok(
        await view.isVisible(),
        "Toggling the sidebar must retain the plugin page.",
      );
      await setSidebar(false);
      await capture("global-view-sidebar-collapsed-by-user");
      assert.ok(
        await view.isVisible(),
        "Collapsing the sidebar must retain the plugin page.",
      );
    }
    await home();
    const returnedCollapsed = await capture("home-after-collapsed-global-view");
    if (returnedCollapsed.sidebarExpanded)
      failures.push(
        `Leaving ${title} changed the collapsed sidebar preference.`,
      );
    return {
      observations,
      displayModeRequests,
      failures,
      passed: failures.length === 0,
    };
  } finally {
    await home();
    await setSidebar(originalExpanded);
  }
}
