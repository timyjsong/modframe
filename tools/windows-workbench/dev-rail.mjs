import path from 'node:path';
import { readFile, readdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { modPreferences } from '../../experiments/native-rail/mods.mjs';
import { pinStore } from '../../experiments/native-rail/pins.mjs';

// The plugin identifies its own data directory. Never select another profile
// or guess a vendor-generated plugin hash. No webview receives a Node binding.
async function managerDirectory(home) {
  const parent = path.join(home, 'plugins/data/agent-plugins');
  const entries = await readdir(parent, { withFileTypes: true }).catch((e) => {
    if (e.code === 'ENOENT') return [];
    throw e;
  });
  const matches = [];
  for (const entry of entries.filter((e) => e.isDirectory())) {
    const folder = path.join(parent, entry.name);
    const owner = await readFile(path.join(folder, 'mod-manager.owner'), 'utf8').catch((e) => {
      if (e.code === 'ENOENT') return '';
      throw e;
    });
    if (owner === 'mod-manager-v1') matches.push(folder);
  }
  if (matches.length > 1)
    throw Error('Multiple Mod Manager installations in the development profile.');
  return matches[0];
}

export async function runDevRail(page, home, signal) {
  const expected = path.resolve(process.env.LOCALAPPDATA, 'CodexDesktopMods/Development/codex');
  if (path.resolve(home) !== expected) throw Error('Expected the dedicated development profile.');
  const bundle = await readFile(new URL('../../dist/dev-rail.js', import.meta.url), 'utf8');
  let folder,
    previous,
    documentChanged = true;
  const navigated = (frame) => {
    if (frame === page.mainFrame()) documentChanged = true;
  };
  page.on('framenavigated', navigated);
  try {
    while (!signal.aborted && !page.isClosed()) {
      folder ??= await managerDirectory(home);
      const url = new URL(page.url());
      if (
        folder &&
        url.protocol === 'app:' &&
        url.host === '-' &&
        url.pathname === '/index.html' &&
        !/avatar-overlay|detached-window/.test(url.search)
      ) {
        const mods = modPreferences(folder);
        const settings = {
          enabled: mods.enabled('rail-pins'),
          showChatAction: mods.showChatAction(),
        };
        const state = JSON.stringify(settings);
        if (documentChanged || previous !== state) {
          const install = documentChanged;
          documentChanged = false;
          try {
            if (
              install &&
              !(await page.evaluate(() => !!window[Symbol.for('mod-manager.dev.rail')]))
            )
              await page.evaluate(bundle);
            const legacy = settings.enabled ? pinStore(path.join(folder, 'pins')).list() : [];
            const applied = await page.evaluate(
              ({ settings, legacy }) => {
                if (
                  window !== window.top ||
                  location.protocol !== 'app:' ||
                  location.host !== '-' ||
                  location.pathname !== '/index.html' ||
                  /avatar-overlay|detached-window/.test(location.search)
                )
                  return false;
                const apply = window[Symbol.for('mod-manager.dev.rail')];
                if (!apply) return false;
                apply(settings, legacy);
                return true;
              },
              { settings, legacy },
            );
            if (applied) previous = state;
            else documentChanged = true;
          } catch (error) {
            if (page.isClosed() || signal.aborted) return;
            if (documentChanged || /execution context was destroyed/i.test(error.message)) {
              documentChanged = true;
            } else {
              // Keep the app usable after an incompatible native UI change.
              // Retry on the next preference change or document navigation.
              previous = state;
              console.warn(
                'Could not activate Rail Pins in the development renderer.',
                error.message,
              );
            }
          }
        }
      }
      await delay(folder ? 250 : 750, undefined, { signal }).catch((e) => {
        if (e.name !== 'AbortError') throw e;
      });
    }
  } finally {
    page.off('framenavigated', navigated);
  }
}
