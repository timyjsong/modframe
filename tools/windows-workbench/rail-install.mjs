import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { openManagerGuest } from './manager-guest.mjs';
import { verifyPinNavigation, verifySessionPin, verifyPinHomeDestination } from './session-pin.mjs';

const title = 'Rail Pins panel example';
const control = 'Rail Pins navigation control';

async function until(test, message) {
  for (const deadline = Date.now() + 20000; Date.now() < deadline;) {
    if (await test()) return;
    await delay(150);
  }
  throw new Error(message);
}

async function drag(page, source, destination) {
  await source.scrollIntoViewIfNeeded();
  const box = await source.boundingBox();
  assert.ok(box);
  const x = box.x + Math.min(18, box.width / 2);
  const y = box.y + box.height / 2;
  assert.ok(
    await source.evaluate((el, point) => el.contains(document.elementFromPoint(...point)), [x, y]),
  );
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + 8, y, { steps: 4 });
    await page.mouse.move(destination.x, destination.y, { steps: 30 });
  } finally {
    await page.mouse.up();
  }
}

function nativeOrder(rail) {
  return rail
    .locator('button[data-sidebar-destination]')
    .evaluateAll((buttons) =>
      buttons
        .filter((button) => !button.closest('section[aria-label="Pinned chats"]'))
        .map((button) => button.dataset.sidebarDestination),
    );
}

async function verifyPinPlacement(rail, pin, before) {
  const section = rail.getByRole('region', {
    name: 'Pinned chats',
    exact: true,
  });
  assert.equal(await section.count(), 1, 'Expected one Pinned chats section inside the rail.');
  assert.equal(await section.getByRole('button', { name: title, exact: true }).count(), 1);
  assert.ok(await pin.isVisible());
  assert.deepEqual(await nativeOrder(rail), before, 'Pinning changed the existing rail items.');
  const followsPins = await section.evaluate((el) => {
    const rail = el.closest('[data-app-navigation-rail]');
    const buttons = [...rail.querySelectorAll('button[data-sidebar-destination]')].filter(
      (button) => !el.contains(button) && button.getClientRects().length,
    );
    const top = el.getBoundingClientRect().top;
    return (
      buttons.length > 0 &&
      buttons.every(
        (button) =>
          (button.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
          button.getBoundingClientRect().bottom <= top + 1,
      )
    );
  });
  assert.ok(followsPins, 'Pinned chats must follow the existing items in the rail pin group.');
}

async function observePluginDrop(page, rail, source, drop, before, verifyNavigation) {
  const pin = rail.getByRole('button', { name: title, exact: true });
  assert.equal(await pin.count(), 0, 'The fixture must start without a rail button.');
  assert.ok(
    await page.evaluate(() => !window[Symbol.for('mod-manager.dev.rail')] && !window.__railPins),
    'A renderer mod is active in the plugin-only check.',
  );
  // Record event kinds during this one gesture. Do not read drag payloads.
  const trace = await source.evaluateHandle((el) => {
    const signal = new AbortController();
    const result = {
      pressedChat: false,
      releasedOverRail: false,
      browserDrag: false,
      transferTypes: [],
    };
    el.addEventListener(
      'pointerdown',
      () => {
        result.pressedChat = true;
      },
      { capture: true, signal: signal.signal },
    );
    window.addEventListener(
      'pointerup',
      (e) => {
        result.releasedOverRail = !!document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest('[data-app-navigation-rail]');
      },
      { capture: true, signal: signal.signal },
    );
    window.addEventListener(
      'dragstart',
      (e) => {
        result.browserDrag = true;
        result.transferTypes = Array.from(e.dataTransfer?.types ?? []);
      },
      { capture: true, signal: signal.signal },
    );
    return { result, stop: () => signal.abort() };
  });
  try {
    await drag(page, source, drop);
    const appeared = await pin.waitFor({ state: 'visible', timeout: 5000 }).then(
      () => true,
      (e) => {
        if (e.name === 'TimeoutError') return false;
        throw e;
      },
    );
    const result = await trace.evaluate((t) => t.result);
    console.log('Plugin-only rail gesture:', JSON.stringify({ ...result, pinAppeared: appeared }));
    assert.ok(
      result.pressedChat && (result.releasedOverRail || result.browserDrag),
      'Gesture did not reach the expected locations.',
    );
    assert.ok(appeared, 'Installing the plugin did not give the chat a button on the narrow rail.');
    try {
      await verifyPinPlacement(rail, pin, before);
      await verifyNavigation(pin);
    } finally {
      const box = await rail.boundingBox();
      await drag(page, pin, { x: box.x + box.width + 115, y: drop.y });
      await pin.waitFor({ state: 'detached', timeout: 5000 });
      assert.deepEqual(
        await nativeOrder(rail),
        before,
        'Unpinning changed the existing rail items.',
      );
    }
  } finally {
    await trace.evaluate((t) => t.stop());
    await trace.dispose();
  }
}

export async function verifyInstall(
  page,
  endpoint,
  pid,
  {
    pluginOnly = false,
    platform = false,
    savedPins,
    beforeDetails,
    keepInstalled = false,
    fixtureId,
  } = {},
) {
  const rail = page.locator('[data-app-navigation-rail]');
  const section = rail.locator('[data-rail-pins-section]');
  const pin = rail
    .locator('[data-rail-pin]')
    .and(rail.getByRole('button', { name: title, exact: true }));
  const rows = page.locator(
    '[data-app-action-sidebar-thread-row][data-app-action-sidebar-thread-host-id="local"]',
  );
  const row = (name) => rows.and(page.getByRole('group', { name, exact: true }));
  const view = page.locator('webview[title="Mod Manager"]');
  const detailsSelector = platform ? '[aria-label="View Rail Pins details"]' : '#mods .entry';
  async function openDetails(ui) {
    await ui.click(detailsSelector);
    if (platform) {
      await until(
        () => ui.inspect(() =>
          !document.querySelector('#details').hidden &&
          document.querySelector('#mod-name').textContent === 'Rail Pins',
        ),
        'Rail Pins detail navigation did not finish.',
      );
    }
  }
  async function closeDetails(ui) {
    await ui.click('#close');
    if (platform) {
      await until(
        () => ui.inspect(() => document.querySelector('#details').hidden),
        'The return to Library did not finish.',
      );
    }
  }

  async function explore() {
    const entries = page.locator('[data-explore-row]');
    if (!(await entries.first().isVisible()))
      await rail
        .getByRole('button', { name: /^(Your stuff|Explore)$/i })
        .evaluate((el) => el.click());
    const entry = entries.getByText('Mod Manager', { exact: true });
    await entry.waitFor({ timeout: 25000 });
    assert.equal(await entry.count(), 1);
    assert.equal(await entries.getByText('Rail Pins', { exact: true }).count(), 0);
    assert.equal(await entries.getByText(title, { exact: true }).count(), 0);
    return entry;
  }
  async function details() {
    await beforeDetails?.();
    await (await explore()).evaluate((el) => el.click());
    await view.waitFor();
    const ui = await openManagerGuest(endpoint, pid);
    try {
      if (platform) {
        await ui.click('#refresh');
        await until(
          async () => (await ui.text('#dashboard-status')) === 'Library refreshed.',
          'Library did not refresh.',
        );
      }
      await openDetails(ui);
      return ui;
    } catch (error) {
      ui.close();
      throw error;
    }
  }
  async function leaveManager() {
    await rail
      .locator('button[data-sidebar-destination^="builtin:"]')
      .first()
      .evaluate((el) => el.click());
    await view.waitFor({ state: 'hidden' });
    if (!(await row(title).first().isVisible())) {
      const chats = rail.getByRole('button', { name: /^(Codex|Chats)$/ }).first();
      if (await chats.isVisible()) await chats.evaluate((el) => el.click());
    }
  }
  async function install(ui, on) {
    await ui.click('#install');
    await until(
      async () => (await ui.text('#install')) === (on ? 'Uninstall' : 'Install'),
      'Installation state did not settle.',
    );
  }
  async function enable(ui) {
    await ui.click('#enabled');
    await until(
      async () =>
        (await ui.text('#dialog-status')) === (platform ? 'Preference saved.' : 'Settings saved.'),
      'Enable preference did not settle.',
    );
  }
  let ui = await details();
  const installed = (await ui.text('#install')) === 'Uninstall';
  let enabled;
  let key;
  const saved =
    savedPins ??
    (() =>
      page.evaluate(() =>
        JSON.parse(
          localStorage.getItem('codex-desktop-mods/v1/data/rail-pins') ?? '{"pins":[]}',
        ).pins.map((p) => p.key),
      ));
  try {
    if (installed) {
      await ui.click('#settings');
      enabled = await ui.checked('#enabled');
      await closeDetails(ui);
      await openDetails(ui);
      await install(ui, false);
    }
    await section.waitFor({ state: 'detached' });
    await install(ui, true);
    await ui.click('#settings');
    enabled ??= await ui.checked('#enabled');
    if (!enabled) await enable(ui);
    await closeDetails(ui);
    ui.close();
    ui = undefined;
    await leaveManager();
    if (!pluginOnly) await section.waitFor({ state: 'attached' });
    if (platform) {
      const show = page.getByRole('button', {
        name: 'Show sidebar',
        exact: true,
      });
      if (await show.isVisible()) await show.click();
      // The native list is virtualized. Locate an older synthetic fixture by
      // scrolling its list, rather than assuming the last launch's position.
      for (let attempt = 0; attempt < 50 && !(await row(title).first().isVisible()); attempt++) {
        const moved = await rows.first().evaluate((el) => {
          for (let p = el.parentElement; p; p = p.parentElement) {
            if (
              p.scrollHeight > p.clientHeight + 1 &&
              /auto|scroll/.test(getComputedStyle(p).overflowY)
            ) {
              const before = p.scrollTop;
              p.scrollTop += p.clientHeight * 0.7;
              return p.scrollTop !== before;
            }
          }
          return false;
        });
        await delay(150);
        if (!moved) break;
      }
    }
    await row(title).first().waitFor();
    if (!platform) await row(control).first().waitFor();
    const candidates = await row(title).evaluateAll((nodes) =>
      Array.from(new Set(nodes.map((node) => node.dataset.appActionSidebarThreadId))),
    );
    const fixture = fixtureId ?? process.env.MOD_MANAGER_TEST_THREAD;
    const id = fixture
      ? 'local:' + fixture
      : candidates.length === 1
        ? candidates[0]
        : platform
          ? candidates.sort()[0]
          : undefined;
    assert.ok(
      candidates.includes(id),
      'Ambiguous fixture name. Select its UUID with MOD_MANAGER_TEST_THREAD.',
    );
    assert.ok(id?.startsWith('local:'));
    const targetKey = JSON.stringify(['local', 'local', id]);
    assert.ok(!(await saved()).includes(targetKey), 'The test chat must start unpinned.');
    key = targetKey;
    const bar = await rail.boundingBox();
    const drop = { x: bar.x + bar.width / 2, y: bar.y + bar.height * 0.62 };
    assert.ok(
      await rail.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), drop),
    );
    const source = row(title).and(page.locator('[data-app-action-sidebar-thread-id="' + id + '"]'));
    const before = await nativeOrder(rail);
    if (pluginOnly) {
      await observePluginDrop(
        page,
        rail,
        source.locator('[data-thread-title]').first(),
        drop,
        before,
        async (hostPin) => {
          await verifyPinNavigation(page, hostPin, {
            title,
            targetId: id,
            hostId: 'local',
          });
          try {
            await explore();
          } finally {
            await page.keyboard.press('Escape');
          }
        },
      );
      return;
    }
    await drag(page, source.locator('[data-thread-title]').first(), drop);
    await pin.waitFor();
    await verifyPinPlacement(rail, pin, before);
    assert.equal(await pin.getAttribute('data-rail-pin'), key);
    if (platform)
      await verifyPinNavigation(page, pin, {
        title,
        targetId: id,
        hostId: 'local',
        fromHome: true,
      });
    else await verifySessionPin(page);
    if (platform) {
      await verifyPinHomeDestination(page, pin, {
        targetId: id,
        hostId: 'local',
      });
      const hide = page.getByRole('button', {
        name: 'Hide sidebar',
        exact: true,
      });
      if (await hide.isVisible()) await hide.click();
      const show = page.getByRole('button', {
        name: 'Show sidebar',
        exact: true,
      });
      await show.waitFor();
      try {
        await verifyPinPlacement(rail, pin, before);
        await pin.click({ trial: true });
      } finally {
        await show.click();
        await hide.waitFor();
      }
    } else {
      await page.keyboard.press('Control+Shift+s');
      try {
        await source.first().waitFor({ state: 'hidden', timeout: 5000 });
        await verifyPinPlacement(rail, pin, before);
        await pin.click({ trial: true });
      } finally {
        await page.keyboard.press('Control+Shift+s');
        await source.first().waitFor({ state: 'visible', timeout: 5000 });
      }
    }
    ui = await details();
    await ui.click('#settings');
    await enable(ui);
    await pin.waitFor({ state: 'detached' });
    assert.ok((await saved()).includes(key));
    await enable(ui);
    await pin.waitFor();
    await closeDetails(ui);
    ui.close();
    ui = undefined;
    await leaveManager();
    const box = await pin.boundingBox();
    await drag(page, pin, {
      x: bar.x + bar.width + 115,
      y: box.y + box.height / 2,
    });
    await until(async () => !(await saved()).includes(key), 'Drag-away did not remove the pin.');
    await pin.waitFor({ state: 'detached' });
    assert.deepEqual(await nativeOrder(rail), before, 'Unpinning changed the existing rail items.');
    console.log(
      'Live install, drag-to-pin, rail placement, collapsed sidebar, navigation, disable/re-enable and drag-away passed.',
    );
  } finally {
    ui?.close();
    if (
      key &&
      (await saved()).includes(key) &&
      (await pin.getAttribute('data-rail-pin', { timeout: 2000 }).catch(() => undefined)) === key
    )
      await pin.press('Delete');
    if (!keepInstalled && (!installed || enabled !== undefined)) {
      if (await view.isVisible()) await leaveManager();
      const restore = await details();
      try {
        if (installed && (await restore.text('#install')) === 'Install')
          await install(restore, true);
        if ((await restore.text('#install')) === 'Uninstall' && enabled !== undefined) {
          await restore.click('#settings');
          if ((await restore.checked('#enabled')) !== enabled) await enable(restore);
          await closeDetails(restore);
          await openDetails(restore);
        }
        if (!installed && (await restore.text('#install')) === 'Uninstall')
          await install(restore, false);
      } finally {
        restore.close();
      }
    }
    if (platform && (await view.isVisible())) await leaveManager();
  }
}
