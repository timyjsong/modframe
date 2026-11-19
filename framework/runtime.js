const prefix = 'codex-desktop-mods/v1/';

function jsonStore(storage, key) {
  return {
    read() {
      const value = storage.getItem(key);
      return value === null ? undefined : JSON.parse(value);
    },
    write(value) {
      storage.setItem(key, JSON.stringify(value));
    },
  };
}

// Activation is synchronous. A mod registers cleanup as it acquires resources,
// so even a partial activation can be unwound independently.
export function createRuntime(mods, storage, app) {
  const entries = new Map();
  for (const mod of mods) {
    const preference = jsonStore(storage, prefix + 'enabled/' + mod.id);
    const data = jsonStore(storage, prefix + 'data/' + mod.id);
    const entry = { mod, preference, data, scope: null, enabled: mod.defaultEnabled, error: '' };
    entries.set(mod.id, entry);
    try {
      const saved = preference.read();
      if (saved !== undefined && typeof saved !== 'boolean')
        throw new Error('Invalid enabled setting.');
      entry.enabled = saved ?? mod.defaultEnabled;
      if (entry.enabled) mount(entry);
    } catch (error) {
      entry.error = error instanceof Error ? error.message : String(error);
    }
  }

  function mount(entry) {
    const scope = new AbortController();
    entry.scope = scope;
    try {
      entry.mod.activate({ app, storage: entry.data, signal: scope.signal });
    } catch (error) {
      scope.abort();
      entry.scope = null;
      throw error;
    }
  }

  return {
    list() {
      return Array.from(entries.values(), ({ mod, enabled, error }) => ({
        id: mod.id,
        name: mod.name,
        version: mod.version,
        enabled,
        error,
      }));
    },
    setEnabled(id, enabled) {
      const entry = entries.get(id);
      if (!entry || typeof enabled !== 'boolean') throw new Error('Invalid mod selection.');
      try {
        entry.preference.write(enabled);
        entry.enabled = enabled;
        entry.error = '';
        if (enabled && !entry.scope) mount(entry);
        if (!enabled) {
          entry.scope?.abort();
          entry.scope = null;
        }
      } catch (error) {
        entry.error = error instanceof Error ? error.message : String(error);
      }
    },
    dispose() {
      for (const entry of entries.values()) {
        entry.scope?.abort();
        entry.scope = null;
      }
    },
  };
}
