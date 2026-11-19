import { app } from './app.js';
import { createRuntime } from './runtime.js';
import { mountManager } from './manager.js';

const instance = Symbol.for('codex-desktop-mods/runtime');
export function start(mods, storage = window.localStorage) {
  if (window !== window.top || window[instance]) return;
  const scope = new AbortController();
  window[instance] = scope;
  function mount() {
    if (!app.rail()) {
      const observer = new MutationObserver(() => {
        if (app.rail()) {
          observer.disconnect();
          activate();
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'data-app-navigation-rail',
          'data-sidebar-destination',
          'data-appearance',
        ],
      });
      scope.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
      return;
    }
    activate();
  }
  function activate() {
    const runtime = createRuntime(mods, storage, app);
    scope.signal.addEventListener('abort', () => runtime.dispose(), { once: true });
    mountManager(runtime, app, scope.signal);
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true, signal: scope.signal });
  window.addEventListener(
    'pagehide',
    (event) => {
      if (!event.persisted) {
        scope.abort();
        delete window[instance];
      }
    },
    { once: false, signal: scope.signal },
  );
}
