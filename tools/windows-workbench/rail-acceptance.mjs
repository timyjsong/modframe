import assert from 'node:assert/strict';

// Run only in the PID-verified, headless development profile. Existing remote
// and ChatGPT chats are read-only navigation samples. Rename only our fixture;
// never send a message, change a host connection, or print account metadata.
export async function verifyAdditionalPins(page, { fixtureId, savedPins }) {
  assert.match(fixtureId, /^[a-zA-Z0-9-]+$/, 'The harness must identify its owned fixture.');
  assert.equal(typeof savedPins, 'function');
  page.setDefaultTimeout(15000);
  const rail = page.locator('[data-app-navigation-rail]');
  const pins = rail.locator('[data-rail-pin]');
  const keys = () => pins.evaluateAll((nodes) => nodes.map((node) => node.dataset.railPin));
  const before = await keys();
  assert.equal(before.length, 0, 'Run native acceptance with an empty development pin list.');
  const nativeBefore = await rail
    .locator('[data-sidebar-destination]')
    .evaluateAll((nodes) => nodes.map((node) => node.dataset.sidebarDestination));
  const added = [];
  let renamed = false;
  const fixtureTitle = 'Rail Pins panel example';
  const renameTitle = 'Rail Pins renamed example';
  const row = (title) =>
    page
      .locator(
        `[data-app-action-sidebar-thread-id="local:${fixtureId}"][data-app-action-sidebar-thread-host-id="local"]`,
      )
      .and(page.getByRole('group', { name: title, exact: true }))
      .first();
  const pin = (key) => rail.locator(`[data-rail-pin=${JSON.stringify(key)}]`);
  async function mode(name) {
    const switcher = page.getByRole('button', {
      name: /Switch mode, current mode:/,
    });
    if ((await switcher.getAttribute('aria-label')).endsWith(name)) return;
    await switcher.click();
    await page.getByRole('menuitem', { name: new RegExp('^' + name) }).click();
  }
  async function drag(source, x, y) {
    await source.scrollIntoViewIfNeeded();
    const box = await source.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + Math.min(18, box.width / 2), box.y + box.height / 2);
    await page.mouse.down();
    try {
      await page.mouse.move(box.x + 26, box.y + box.height / 2, { steps: 4 });
      await page.mouse.move(x, y, { steps: 30 });
    } finally {
      await page.mouse.up();
    }
  }
  async function add(source, kind) {
    const previous = await keys();
    const box = await rail.locator('[data-rail-pins-section]').boundingBox();
    assert.ok(box);
    await drag(source, box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(
      (before) =>
        [...document.querySelectorAll('[data-rail-pin]')].some(
          (el) => !before.includes(el.dataset.railPin),
        ),
      previous,
    );
    const key = (await keys()).find((key) => !previous.includes(key));
    added.push(key);
    const identity = JSON.parse(key);
    assert.equal(identity[0], kind);
    if (kind === 'chatgpt')
      assert.equal(identity[1], '', 'A cloud chat must not inherit the current Codex host.');
    await pin(key).hover();
    await page.waitForFunction((key) => {
      const pin = [...document.querySelectorAll('[data-rail-pin]')].find(
        (el) => el.dataset.railPin === key,
      );
      return (
        pin?.getAttribute('aria-describedby') &&
        document.getElementById(pin.getAttribute('aria-describedby'))?.textContent ===
          pin.getAttribute('aria-label')
      );
    }, key);
    assert.equal(
      await pin(key).evaluate((el) => getComputedStyle(el).cursor),
      await rail
        .locator('[data-sidebar-destination="builtin:projects"]')
        .evaluate((el) => getComputedStyle(el).cursor),
    );
    await rail.locator('[data-sidebar-destination="builtin:customize"]').click();
    await pin(key).click();
    await page.waitForFunction((key) => {
      const pin = [...document.querySelectorAll('[data-rail-pin]')].find(
        (el) => el.dataset.railPin === key,
      );
      return (
        pin?.getAttribute('aria-current') === 'page' &&
        document.querySelector('[data-sidebar-destination="builtin:home"][aria-current="page"]')
      );
    }, key);
    await rail.locator('[data-sidebar-destination="builtin:customize"]').click();
    await page.getByRole('button', { name: 'Search installed plugins', exact: true }).waitFor();
    assert.notEqual(await pin(key).getAttribute('aria-current'), 'page');
    await pin(key).click();
    return { key };
  }
  async function rename(from, to) {
    await mode('Codex');
    await row(from).locator('[data-thread-title]').dblclick();
    await page.waitForFunction(
      (title) => [...document.querySelectorAll('input')].some((input) => input.value === title),
      from,
    );
    const input = page.getByRole('textbox').filter({ visible: true });
    const editor = await input.all();
    const target = await (async () => {
      for (const item of editor) if ((await item.inputValue()) === from) return item;
      throw Error('Native rename editor was not found for the synthetic chat.');
    })();
    await target.fill(to);
    await target.press('Enter');
    await row(to).waitFor();
  }
  try {
    await mode('Codex');
    const local = await add(row(fixtureTitle), 'local');
    assert.equal(JSON.parse(local.key)[1], 'local');
    await rename(fixtureTitle, renameTitle);
    renamed = true;
    await page.waitForFunction(
      ({ key, title }) =>
        [...document.querySelectorAll('[data-rail-pin]')]
          .find((el) => el.dataset.railPin === key)
          ?.getAttribute('aria-label') === title,
      { key: local.key, title: renameTitle },
    );
    const remoteRow = page
      .locator(
        '[data-app-action-sidebar-thread-row]:not([data-app-action-sidebar-thread-host-id="local"])',
      )
      .first();
    await remoteRow.waitFor();
    const remote = await add(remoteRow, 'local');
    assert.notEqual(JSON.parse(remote.key)[1], 'local');
    const initialOrder = await keys();
    const firstBox = await pin(initialOrder[0]).boundingBox();
    const moving = initialOrder.at(-1);
    await drag(pin(moving), firstBox.x + firstBox.width / 2, firstBox.y + 2);
    await page.waitForFunction(
      (key) => document.querySelector('[data-rail-pin]')?.dataset.railPin === key,
      moving,
    );
    assert.notDeepEqual(await keys(), initialOrder);
    await mode('ChatGPT');
    const cloudRow = page.locator('[data-sidebar-archive-chatgpt-id]').first();
    // The host loads older chats as the sidebar reaches the end. A cold profile
    // can initially show only recent local test chats, even in ChatGPT mode.
    for (let attempt = 0; attempt < 50 && !(await cloudRow.count()); attempt++) {
      await page.locator('[data-app-action-sidebar-scroll]').evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await page.waitForTimeout(250);
    }
    await cloudRow.waitFor();
    await add(cloudRow, 'chatgpt');
    assert.deepEqual(
      await rail
        .locator('[data-sidebar-destination]')
        .evaluateAll((nodes) => nodes.map((node) => node.dataset.sidebarDestination)),
      nativeBefore,
    );
    console.log(
      'Native local, remote and ChatGPT drag, Home selection, first-click Plugins, tooltip, cursor, reorder and local rename checks passed.',
    );
  } finally {
    if (renamed) await rename(renameTitle, fixtureTitle);
    for (const key of added.reverse()) {
      if (!(await pin(key).count())) continue;
      const box = await rail.boundingBox();
      await drag(pin(key), box.x + box.width + 140, box.y + 300);
      await pin(key).waitFor({ state: 'detached' });
    }
    assert.deepEqual(await keys(), before, 'The check must retain pre-existing development pins.');
    // DOM removal precedes the acknowledged storage write. Do not terminate
    // this disposable process while its last test cleanup is still in flight.
    for (
      let attempt = 0;
      attempt < 50 && JSON.stringify(await savedPins()) !== JSON.stringify(before);
      attempt++
    )
      await page.waitForTimeout(100);
    assert.deepEqual(await savedPins(), before, 'Pin cleanup must reach persistent storage.');
    await mode('Codex');
  }
}
