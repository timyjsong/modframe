import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('disabling Rail Pins preserves host menu actions and invalidates pending pin actions', async (t) => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.DESKTOP_MODS_BROWSER || 'msedge',
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('../dist/index.html', import.meta.url).href);
  const row = page.locator('[data-path="/local/release"]');
  await row.evaluate((element) => {
    // The desktop bridge answers asynchronously, after the user chooses an item.
    window.menuFixture = { hostSelections: 0 };
    element.__reactFiberFixture = {
      memoizedProps: {
        items: [
          {
            id: 'host-action',
            label: 'Host action',
            onSelect() {
              window.menuFixture.hostSelections++;
            },
          },
        ],
      },
    };
    window.electronBridge = {
      showContextMenu(items) {
        return new Promise((resolve) => {
          window.menuFixture.pending = {
            ids: items.map((item) => item.id),
            choose(id) {
              delete window.menuFixture.pending;
              resolve({ id });
            },
          };
        });
      },
    };
  });
  const toggle = page.getByRole('switch', { name: 'Rail Pins' });
  const mods = page.getByRole('button', { name: 'Mods', exact: true });
  const done = page.getByRole('button', { name: 'Done' });
  const saved = () =>
    page.evaluate(() => localStorage.getItem('codex-desktop-mods/v1/data/rail-pins'));
  const stateBefore = await saved();
  async function openMenu() {
    await row.dispatchEvent('contextmenu');
    await page.waitForFunction(() => window.menuFixture.pending?.ids.includes('rail-pins-toggle'));
  }

  await openMenu();
  await mods.click();
  await toggle.uncheck();
  await page.evaluate(() => window.menuFixture.pending.choose('host-action'));
  assert.equal(await page.evaluate(() => window.menuFixture.hostSelections), 1);
  assert.equal(await saved(), stateBefore);

  await toggle.check();
  await done.click();
  await openMenu();
  await mods.click();
  await toggle.uncheck();
  await row.evaluate((el) => {
    el.dataset.appActionSidebarThreadTitle = 'Updated checklist';
  });
  assert.equal(await saved(), stateBefore);
  await toggle.check();
  await page.evaluate(() => window.menuFixture.pending.choose('rail-pins-toggle'));
  await done.click();
  const pins = page.locator('[data-rail-pin]');
  assert.deepEqual(
    await pins.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label'))),
    ['Updated checklist', 'Design notes'],
  );
  assert.equal(await page.evaluate(() => window.menuFixture.hostSelections), 1);
  await openMenu();
  await page.evaluate(() => window.menuFixture.pending.choose('rail-pins-toggle'));
  assert.equal(await pins.count(), 1);
  assert.equal(await pins.getAttribute('aria-label'), 'Design notes');
});
