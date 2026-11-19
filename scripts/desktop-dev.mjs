// Run the native app against dedicated development data. Smoke tests use a disposable profile.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

if (process.platform !== 'win32')
  throw new Error('This test requires the Windows desktop package.');
const bundle = await readFile(new URL('../dist/desktop-mods.js', import.meta.url), 'utf8');
const smoke = process.argv.includes('--smoke');
const root = smoke
  ? await mkdtemp(path.join(tmpdir(), 'desktop-mods-native-'))
  : path.join(process.env.LOCALAPPDATA, 'CodexDesktopMods', 'Development');
if (smoke) assert.equal(path.dirname(path.resolve(root)), path.resolve(tmpdir()));
const profile = path.join(root, 'chromium');
await mkdir(profile, { recursive: true });
const portFile = path.join(profile, 'DevToolsActivePort');
const readEndpoint = (starting = false) =>
  readFile(portFile, 'utf8').catch((error) => {
    if (error.code === 'ENOENT' || (starting && error.code === 'EBUSY')) return '';
    throw error;
  });
const previousEndpoint = await readEndpoint();
const alias = path.join(
  process.env.LOCALAPPDATA,
  'Microsoft',
  'WindowsApps',
  'chatgpt-desktop.exe',
);
const child = spawn(
  alias,
  [
    ...(smoke ? ['--headless=new', '--no-startup-window'] : []),
    '--user-data-dir=' + profile,
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    '--no-first-run',
  ],
  {
    windowsHide: smoke,
    stdio: 'ignore',
    env: {
      ...process.env,
      CODEX_HOME: path.join(root, 'codex'),
      CODEX_ELECTRON_USER_DATA_PATH: path.join(root, 'electron'),
    },
  },
);
let launchError;
child.once('error', (error) => {
  launchError = error;
});
const exited = new Promise((resolve) => child.once('close', resolve));
let browser,
  session,
  verified = false;
try {
  let endpoint;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (launchError) throw launchError;
    if (child.exitCode !== null)
      throw new Error('The isolated native process exited during startup.');
    const info = await readEndpoint(true);
    const [port, route] = info.trim().split(/\r?\n/);
    if (
      info !== previousEndpoint &&
      /^\d+$/.test(port) &&
      /^\/devtools\/browser\/[\w-]+$/.test(route)
    ) {
      endpoint = 'ws://127.0.0.1:' + port + route;
      break;
    }
    await delay(200);
  }
  if (!endpoint) throw new Error('The isolated profile did not expose a test endpoint.');
  browser = await chromium.connectOverCDP(endpoint, { timeout: 6000 });
  session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  assert.ok(
    processInfo.some((proc) => proc.type === 'browser' && proc.id === child.pid),
    'Browser must belong to the process launched by this test',
  );
  verified = true;

  const context = browser.contexts()[0];
  let page;
  for (let attempt = 0; attempt < 100 && !page; attempt++) {
    page = context
      .pages()
      .find(
        (p) =>
          p.url().split(/[?#]/)[0] === 'app://-/index.html' &&
          !/avatar-overlay|detached-window/.test(p.url()),
      );
    if (!page) await delay(200);
  }
  assert.ok(page, 'Native main renderer did not open');
  const mainOnly =
    "if (window === window.top && location.protocol === 'app:' && location.host === '-' && location.pathname === '/index.html' && !/avatar-overlay|detached-window/.test(location.href)) {\n" +
    bundle +
    '\n}';
  await context.addInitScript({ content: mainOnly });
  if (!smoke) {
    await page.evaluate(mainOnly);
    console.log(
      'Development profile opened. Mods appears on the navigation rail after sign-in. Quit the development instance to finish.',
    );
    await exited;
  } else {
    await smokeTest(page, mainOnly);
  }
} finally {
  if (verified && child.exitCode === null) await session.send('Browser.close').catch(() => {});
  if (verified) await browser?.close().catch(() => {});
  if (child.pid && child.exitCode === null) {
    const closed = await Promise.race([exited.then(() => true), delay(3000, false)]);
    if (!closed) child.kill();
  }
  await exited;
  if (smoke) await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

async function smokeTest(page, mainOnly) {
  const rail = page.locator('[data-app-navigation-rail]');
  try {
    await rail.waitFor({ state: 'attached', timeout: 15000 });
  } catch (error) {
    const signedOut = await page.evaluate(() =>
      /sign in|log in|continue with/i.test(document.body?.innerText ?? ''),
    );
    if (!signedOut) throw error;
    await page.evaluate(mainOnly);
    assert.equal(
      await page.locator('.desktop-mods-panel, style[data-mod], [data-rail-pins-owned]').count(),
      0,
    );
    console.log(
      'Verified isolation on the native sign-in screen. SKIP native rail interactions: this fresh profile requires sign-in.',
    );
    return;
  }
  await page.evaluate(() => {
    const key = 'codex-desktop-mods/v1/data/rail-pins';
    if (window.__railPins || localStorage.getItem(key) !== null)
      throw new Error('Expected a fresh test renderer.');
    localStorage.setItem(
      key,
      JSON.stringify({
        schema: 1,
        revision: 2,
        pins: [
          {
            kind: 'local',
            id: 'local:sample',
            hostId: 'local',
            path: '/local/sample',
            title: 'Sample local chat',
          },
          {
            kind: 'chatgpt',
            id: 'sample',
            hostId: '',
            path: '/c/sample',
            title: 'Sample ChatGPT chat',
          },
        ],
      }),
    );
  });
  await page.evaluate(mainOnly);
  const pins = page.locator('[data-rail-pin]');
  const labels = () =>
    pins.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label')));
  const expected = ['Sample local chat', 'Sample ChatGPT chat'];
  await pins.first().waitFor({ state: 'attached' });
  assert.deepEqual(await labels(), expected);
  await page.getByRole('button', { name: 'Mods', exact: true }).evaluate((b) => b.click());
  const toggle = page.getByRole('switch', { name: 'Rail Pins' });
  const other = await page.locator('style[data-mod="sidebar-numbers"]').elementHandle();
  assert.ok(other);
  await toggle.evaluate((input) => input.click());
  assert.equal(await pins.count(), 0);
  assert.ok(await other.evaluate((node) => node.isConnected));
  await toggle.evaluate((input) => input.click());
  assert.deepEqual(await labels(), expected);
  assert.ok(await other.evaluate((node) => node.isConnected));
  console.log(
    'Native manager toggled Rail Pins and restored both pins with Sidebar Numbers still mounted.',
  );
}
