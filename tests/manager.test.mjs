import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { servePreview } from '../scripts/preview.mjs';

test(
  'manager preserves pins, isolates toggles and restores preferences on restart',
  { timeout: 60000 },
  async (t) => {
    const profile = await mkdtemp(path.join(tmpdir(), 'desktop-mods-test-'));
    assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()));
    const server = await servePreview(0);
    const url = 'http://127.0.0.1:' + server.address().port;
    const open = () =>
      chromium.launchPersistentContext(profile, {
        headless: true,
        channel: process.env.DESKTOP_MODS_BROWSER || 'msedge',
      });
    let context;
    t.after(async () => {
      await context?.close();
      await new Promise((resolve) => server.close(resolve));
      await rm(profile, { recursive: true, force: true, maxRetries: 3 });
    });
    context = await open();
    let page = context.pages()[0];
    const errors = [];
    const watch = (page) => page.on('pageerror', (error) => errors.push(error.message));
    watch(page);
    await page.goto(url);
    const pins = () => page.locator('[data-rail-pin]');
    const labels = () =>
      pins().evaluateAll((items) => items.map((item) => item.getAttribute('aria-label')));
    const saved = () =>
      page.evaluate(() => localStorage.getItem('codex-desktop-mods/v1/data/rail-pins'));
    const manager = () => page.getByRole('button', { name: 'Mods', exact: true }).click();
    const toggle = (name) => page.getByRole('switch', { name, exact: true });
    const done = () => page.getByRole('button', { name: 'Done' }).click();

    await pins().first().waitFor();
    assert.deepEqual(await labels(), ['Release checklist', 'Design notes']);
    await page
      .locator('[data-path="/local/roadmap"]')
      .dragTo(pins().first(), { targetPosition: { x: 4, y: 2 } });
    await page.locator('[data-rail-pin][aria-label="Roadmap"]').waitFor();
    const roadmap = page.getByRole('button', { name: 'Roadmap', exact: true });
    await roadmap.press('Alt+ArrowDown');
    await roadmap.click();
    assert.equal(await page.locator('h1').textContent(), 'Roadmap');
    const order = await labels();
    assert.deepEqual(order, ['Release checklist', 'Roadmap', 'Design notes']);
    const stateBefore = await saved();
    await page.evaluate(() => {
      window.numberStyle = document.querySelector('style[data-mod="sidebar-numbers"]');
    });
    await manager();
    for (let cycle = 0; cycle < 3; cycle++) {
      await toggle('Rail Pins').uncheck();
      assert.equal(await page.locator('[data-rail-pins-owned]').count(), 0);
      assert.equal(await saved(), stateBefore);
      assert.ok(await page.evaluate(() => window.numberStyle?.isConnected));
      assert.match(
        await page
          .locator('[data-path="/local/roadmap"]')
          .evaluate((row) => getComputedStyle(row, '::before').content),
        /counter/,
      );
      await toggle('Rail Pins').check();
      assert.deepEqual(await labels(), order);
      assert.equal(await saved(), stateBefore);
    }
    await toggle('Sidebar Numbers').uncheck();
    assert.deepEqual(await labels(), order);
    assert.equal(await page.locator('style[data-mod="sidebar-numbers"]').count(), 0);
    await toggle('Sidebar Numbers').check();
    await toggle('Rail Pins').uncheck();
    await done();

    await context.close();
    context = await open();
    page = context.pages()[0];
    watch(page);
    await page.goto(url);
    await manager();
    assert.equal(await toggle('Rail Pins').isChecked(), false);
    assert.equal(await toggle('Sidebar Numbers').isChecked(), true);
    assert.equal(await pins().count(), 0);
    await toggle('Rail Pins').check();
    assert.deepEqual(await labels(), order);
    assert.equal(await saved(), stateBefore);
    await done();
    await page.reload();
    await pins().first().waitFor();
    assert.deepEqual(await labels(), order);
    assert.equal(await page.getByRole('button', { name: 'Mods', exact: true }).count(), 1);

    // Native startup can reach the renderer before the signed-in rail exists.
    await page.route('**/late-rail', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<body><main>Sign in</main><script src="/desktop-mods.js"></script></body>',
      }),
    );
    await page.goto(url + '/late-rail');
    assert.equal(await page.locator('.desktop-mods-panel, [data-rail-pins-owned]').count(), 0);
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<nav data-app-navigation-rail><div data-appearance="plain"><button data-sidebar-destination="builtin:projects"><span>Projects</span></button></div></nav>',
      );
    });
    await manager();
    assert.deepEqual(await labels(), order);
    await toggle('Sidebar Numbers').uncheck();
    await toggle('Rail Pins').uncheck();
    await done();
    await manager();
    await toggle('Rail Pins').check();
    assert.deepEqual(await labels(), order);
    await page.goto(new URL('../dist/index.html', import.meta.url).href);
    await manager();
    assert.deepEqual(await labels(), ['Release checklist', 'Design notes']);
    await toggle('Rail Pins').uncheck();
    assert.ok(await toggle('Sidebar Numbers').isChecked());
    await toggle('Rail Pins').check();
    assert.deepEqual(await labels(), ['Release checklist', 'Design notes']);
    assert.deepEqual(errors, []);
  },
);
