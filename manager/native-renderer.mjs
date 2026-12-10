// Serialized into the primary app document; no Node or filesystem API is exposed.
export function installRendererHost() {
  const key = Symbol.for("mod-manager.native.ui");
  if (window[key]) return;
  const scopes = new Map();
  function dispose(id) {
    const instance = scopes.get(id);
    if (!instance) return;
    scopes.delete(id);
    instance.scope.abort();
    for (const cleanup of instance.cleanups.reverse()) {
      try {
        cleanup();
      } catch {
        /* Continue releasing other resources. */
      }
    }
  }
  window[key] = {
    async mount(id, activate, settings, saved) {
      if (scopes.has(id)) throw Error("This mod already owns native UI.");
      const instance = {
        scope: new AbortController(),
        cleanups: [],
        state: saved,
        revision: 0,
        savedRevision: 0,
      };
      scopes.set(id, instance);
      const active = () => {
        if (instance.scope.signal.aborted) throw Error("This mod has stopped.");
      };
      const onCleanup = (cleanup) => {
        if (typeof cleanup !== "function")
          throw Error("Expected a cleanup function.");
        if (instance.scope.signal.aborted) cleanup();
        else instance.cleanups.push(cleanup);
      };
      try {
        const cleanup = await activate(
          Object.freeze({
            settings: Object.freeze(settings),
            signal: instance.scope.signal,
            onCleanup,
            storage: Object.freeze({
              read: () => {
                active();
                return structuredClone(instance.state);
              },
              write: (value) => {
                active();
                // Match the backend's JSON storage contract before accepting a write.
                instance.state = JSON.parse(JSON.stringify(value));
                instance.revision++;
              },
            }),
          }),
        );
        if (cleanup !== undefined) onCleanup(cleanup);
        active();
      } catch (error) {
        dispose(id);
        throw error;
      }
    },
    pending(id) {
      const instance = scopes.get(id);
      return instance && instance.revision !== instance.savedRevision
        ? { revision: instance.revision, state: instance.state }
        : null;
    },
    acknowledge(id, revision) {
      const instance = scopes.get(id);
      if (instance)
        instance.savedRevision = Math.max(instance.savedRevision, revision);
    },
    stopUpdates(id) {
      scopes.get(id)?.scope.abort();
    },
    dispose,
    clear() {
      for (const id of [...scopes.keys()]) dispose(id);
    },
  };
  addEventListener("pagehide", () => window[key]?.clear(), { once: true });
}
