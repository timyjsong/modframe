import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('current ChatGPT rows pin with their native route and no inherited Codex host', async (t) => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.DESKTOP_MODS_BROWSER || 'msedge',
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('../dist/index.html', import.meta.url).href);
  await page.locator('[data-rail-pin]').first().waitFor();
  await page.evaluate(() => {
    const row = document.createElement('div');
    row.dataset.sidebarArchiveChatgptId = 'cloud-example';
    row.dataset.sidebarCycleItem = '';
    row.textContent = 'Cloud example';
    row.setAttribute('aria-label', 'Cloud example');
    row.__reactFiberFixture = {
      memoizedProps: { href: '/c/cloud-example', title: 'Cloud example' },
      return: { memoizedProps: { hostId: 'ssh:unrelated-host' } },
    };
    document.querySelector('#chats').append(row);
  });
  const row = page.locator('[data-sidebar-archive-chatgpt-id]');
  await row.dragTo(page.locator('[data-rail-pin]').first());
  const pin = page.locator('[data-rail-pin][aria-label="Cloud example"]');
  await pin.waitFor();
  assert.deepEqual(JSON.parse(await pin.getAttribute('data-rail-pin')), [
    'chatgpt',
    '',
    'cloud-example',
  ]);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('codex-desktop-mods/v1/data/rail-pins')),
  );
  assert.equal(saved.pins.find((pin) => pin.id === 'cloud-example').path, '/c/cloud-example');
  await row.evaluate((row) => {
    row.textContent = 'Renamed cloud example';
    row.__reactFiberFixture.memoizedProps.title = 'Renamed cloud example';
  });
  await page.locator('[data-rail-pin][aria-label="Renamed cloud example"]').waitFor();
});
