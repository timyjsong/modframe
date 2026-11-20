// Signed-in checks reuse the development profile. The unsigned smoke test uses a temporary one.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

if (process.platform !== 'win32')
  throw new Error('This test requires the Windows desktop package.');
const signedInSmoke = process.argv.includes('--signed-in-smoke');
const managerHeadless = process.argv.includes('--headless-manager');
const devManager =
  process.argv.length === 2 || process.argv.includes('--mod-manager') || managerHeadless;
const checkInstall = process.argv.includes('--test-install');
const probePluginDrop = process.argv.includes('--probe-plugin-drop');
const checkNativeEntry = process.argv.includes('--native-entry');
const checkSessionPin = process.argv.includes('--native-session-pin');
const disposable = process.argv.includes('--smoke');
const smoke = disposable || signedInSmoke;
const headless =
  smoke ||
  checkNativeEntry ||
  checkInstall ||
  probePluginDrop ||
  checkSessionPin ||
  managerHeadless;
const waitForSignIn = process.argv.includes('--prepare-smoke');
if (
  !devManager &&
  !checkInstall &&
  !probePluginDrop &&
  !checkSessionPin &&
  !checkNativeEntry &&
  !waitForSignIn &&
  !smoke
)
  throw new Error('Unknown development runner mode.');
const root = disposable
  ? await mkdtemp(path.join(tmpdir(), 'desktop-mods-native-'))
  : path.join(process.env.LOCALAPPDATA, 'CodexDesktopMods', 'Development');
if (disposable) assert.equal(path.dirname(path.resolve(root)), path.resolve(tmpdir()));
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
    ...(headless ? ['--headless=new', '--no-startup-window'] : []),
    '--user-data-dir=' + profile,
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    '--no-first-run',
  ],
  {
    windowsHide: headless,
    stdio: 'ignore',
    env: {
      ...process.env,
      CODEX_HOME: path.join(root, 'codex'),
      CODEX_ELECTRON_USER_DATA_PATH: path.join(root, 'electron'),
      // Windows Store updates are shared across all profiles of the installed package.
      CODEX_SPARKLE_ENABLED: 'false',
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
  const mainPages = () =>
    context
      .pages()
      .filter(
        (candidate) =>
          candidate.url().split(/[?#]/)[0] === 'app://-/index.html' &&
          !/avatar-overlay|detached-window/.test(candidate.url()),
      );
  async function findMain(requireRail, timeout) {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      if (child.exitCode !== null || !browser.isConnected()) {
        throw new Error(
          'Dedicated development process disconnected during startup (exit code ' +
            child.exitCode +
            ').',
        );
      }
      for (const candidate of mainPages()) {
        if (
          !requireRail ||
          (await candidate
            .locator('[data-app-navigation-rail] button[data-sidebar-destination]')
            .first()
            .isVisible()
            .catch(() => false))
        ) {
          return candidate;
        }
      }
      await delay(300);
    }
    if (requireRail) {
      throw new Error(
        'Timed out waiting for the development rail. If the test profile needs sign-in, run npm run desktop:signin.',
      );
    }
    throw new Error('Timed out waiting for the development window.');
  }
  if (probePluginDrop) {
    const { verifyInstall } = await import('../tools/windows-workbench/rail-install.mjs');
    await verifyInstall(await findMain(true, 150000), endpoint, child.pid, { pluginOnly: true });
  } else if (devManager || checkInstall || checkSessionPin) {
    const { runDevRail } = await import('../tools/windows-workbench/dev-rail.mjs');
    const page = await findMain(true, 150000);
    const shutdown = new AbortController();
    exited.then(() => shutdown.abort());
    console.log('Mod Manager development profile ready.');
    const worker = runDevRail(page, path.join(root, 'codex'), shutdown.signal);
    try {
      if (checkInstall || checkSessionPin) {
        const verify = checkInstall
          ? (await import('../tools/windows-workbench/rail-install.mjs')).verifyInstall(
              page,
              endpoint,
              child.pid,
            )
          : (await import('../tools/windows-workbench/session-pin.mjs')).verifySessionPin(page, {
              remote: process.argv.includes('--remote-pin'),
            });
        await Promise.race([
          verify,
          worker.then(() => {
            throw new Error('Development window closed during the test.');
          }),
        ]);
      } else {
        await worker;
      }
    } finally {
      shutdown.abort();
      await worker;
    }
  } else if (checkNativeEntry) {
    const page = await findMain(true, 60000);
    await verifyNativeEntry(page);
  } else if (waitForSignIn) {
    await findMain(false, 30000);
    console.log('Development window ready for manual sign-in. Waiting for its native rail.');
    await findMain(true, Infinity);
    console.log('The development profile is ready for headless tests. Closing its window.');
  } else {
    const page = await findMain(signedInSmoke, 60000);
    const bundle = await readFile(new URL('../dist/native-smoke.js', import.meta.url), 'utf8');
    const mainOnly =
      "if (window === window.top && location.protocol === 'app:' && location.host === '-' && location.pathname === '/index.html' && !/avatar-overlay|detached-window/.test(location.href)) {\n" +
      bundle +
      '\n}';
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
  if (disposable) await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

async function verifyNativeEntry(page) {
  const rail = page.locator('[data-app-navigation-rail]');
  const view = page.locator('webview[title="Mod Manager"]');
  if (await view.isVisible()) {
    await rail
      .locator('button[data-sidebar-destination^="builtin:"]')
      .first()
      .click({ timeout: 15000 });
    await view.waitFor({ state: 'hidden', timeout: 15000 });
  }
  let entry = rail.getByRole('button', { name: 'Mod Manager', exact: true });
  let location = 'pinned rail';
  if (!(await entry.isVisible())) {
    await rail.getByRole('button', { name: /^(Explore|Your stuff)$/i }).click({ timeout: 15000 });
    entry = page.locator('[data-explore-row]').getByText('Mod Manager', { exact: true });
    location = 'Explore menu';
  }
  await entry.click({ timeout: 45000 });
  // The app hosts plugin content in a separate Electron guest.
  await view.waitFor({ state: 'visible', timeout: 30000 });
  console.log('ChatGPT opened the installed plugin from its native ' + location + '.');
}

async function smokeTest(page, mainOnly) {
  const rail = page.locator('[data-app-navigation-rail]');
  try {
    await rail.waitFor({ state: 'attached', timeout: 15000 });
  } catch (error) {
    if (signedInSmoke)
      throw new Error('The signed-in rail did not appear in the headless development profile.', {
        cause: error,
      });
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
    if (window.__railPins || sessionStorage.getItem(key) !== null)
      throw new Error('Expected a fresh test renderer.');
    sessionStorage.setItem(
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
  const expected = ['Sample local chat', 'Sample ChatGPT chat'];
  const checkPinOrder = async () => {
    assert.ok(
      await pins.evaluateAll(
        (items, labels) =>
          items.length === labels.length &&
          items.every((item, index) => item.getAttribute('aria-label') === labels[index]),
        expected,
      ),
      'The rail should display both sample pins in order',
    );
  };
  await pins.first().waitFor({ state: 'attached' });
  await checkPinOrder();
  const openManager = () =>
    page.getByRole('button', { name: 'Mods', exact: true }).evaluate((b) => b.click());
  await openManager();
  const toggle = page.getByRole('switch', { name: 'Rail Pins' });
  const other = await page.locator('style[data-mod="sidebar-numbers"]').elementHandle();
  assert.ok(other);
  await toggle.evaluate((input) => input.click());
  assert.equal(await pins.count(), 0);
  assert.ok(await other.evaluate((node) => node.isConnected));
  await toggle.evaluate((input) => input.click());
  await checkPinOrder();
  assert.ok(await other.evaluate((node) => node.isConnected));
  await toggle.evaluate((input) => input.click());
  await page.addInitScript({ content: mainOnly });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openManager();
  assert.equal(await toggle.isChecked(), false);
  assert.equal(await pins.count(), 0);
  assert.equal(await page.getByRole('switch', { name: 'Sidebar Numbers' }).isChecked(), true);
  await toggle.evaluate((input) => input.click());
  await checkPinOrder();
  console.log(
    'Native rail passed: toggles isolate Rail Pins, both pins retain their order, and the disabled setting survives a renderer reload.',
  );
}
