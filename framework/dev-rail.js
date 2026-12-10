import { app } from './app.js';
import { activate } from '../mods/rail-pins/index.js';
import model from '../mods/rail-pins/core.cjs';

// This entry is loaded only by the dedicated desktop development host.
const key = Symbol.for('mod-manager.dev.rail');
if (
  window === window.top &&
  location.protocol === 'app:' &&
  location.host === '-' &&
  location.pathname === '/index.html' &&
  !/avatar-overlay|detached-window/.test(location.search) &&
  !window[key]
) {
  let mounted, last;
  const storageKey = 'codex-desktop-mods/v1/data/rail-pins';
  const storage = {
    read: () => JSON.parse(localStorage.getItem(storageKey) ?? 'null') ?? undefined,
    write: (state) => localStorage.setItem(storageKey, JSON.stringify(state)),
  };
  function apply(settings, legacy) {
    if (last?.enabled === settings.enabled && last?.showChatAction === settings.showChatAction)
      return;
    mounted?.abort();
    mounted = undefined;
    last = undefined;
    if (settings.enabled) {
      if (storage.read() === undefined && legacy.length) {
        const pins = legacy.map(({ id, hostId = 'local', title }) =>
          model.pin({
            kind: 'local',
            id: 'local:' + id,
            hostId,
            title,
            path:
              '/local/' + id + (hostId === 'local' ? '' : '?' + new URLSearchParams({ hostId })),
          }),
        );
        storage.write(model.state({ schema: 1, revision: 0, pins }));
      }
      mounted = new AbortController();
      try {
        activate({ app, storage, signal: mounted.signal, showChatAction: settings.showChatAction });
      } catch (error) {
        mounted.abort();
        mounted = undefined;
        throw error;
      }
    }
    last = settings;
  }
  window[key] = apply;
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) {
      mounted?.abort();
      delete window[key];
    }
  });
}
