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
  { title, targetId, hostId },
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
    await other
      .locator("[data-thread-title]")
      .evaluate((title) => title.closest("button").click());
    await active(control);
    await pin.scrollIntoViewIfNeeded();
    const box = await pin.boundingBox();
    assert.ok(box, "The native rail button is not visible.");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    assert.ok(
      await pin.evaluate(
        (el, point) => el.contains(document.elementFromPoint(point.x, point.y)),
        { x, y },
      ),
      "Rail button is obscured.",
    );
    await page.mouse.click(x, y);
    await active(title, targetId, hostId);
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
