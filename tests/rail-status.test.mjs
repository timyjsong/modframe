import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSessionStatus } from '../mods/rail-pins/native-status.js';

// Synthetic host contracts, not captured app code or account data. Exercise
// discovery and subscription behavior without mounting any native sidebar row.
async function fixture(t, { legacy = false } = {}) {
  const scopeId = Symbol('account'),
    listeners = new Map(),
    titleListeners = new Set();
  let retained = 0,
    scheduled = 0;
  const scope = {
    store: {
      get: (atom) => atom.value,
      sub(atom, callback) {
        if (!listeners.has(atom)) listeners.set(atom, new Set());
        listeners.get(atom).add(callback);
        return () => listeners.get(atom).delete(callback);
      },
    },
    familyBindings: new Map(),
    titleListeners,
  };
  function family(initial) {
    const atoms = new Map(),
      bindings = new Map();
    const result = {
      kind: 'readable-family',
      scope: { id: scopeId },
      resolve(_scope, _chain, parameter) {
        const key = JSON.stringify(parameter);
        if (!atoms.has(key)) {
          const atom = {
            value: typeof initial === 'function' ? initial(parameter) : initial,
          };
          const value = { atom, store: scope.store };
          atoms.set(key, value);
          bindings.set(key, {
            value,
            disposal: {
              retain() {
                retained++;
                return () => retained--;
              },
            },
          });
        }
        return atoms.get(key);
      },
      publish(parameter, value) {
        const { atom } = this.resolve(null, null, parameter);
        atom.value = value;
        for (const callback of listeners.get(atom) || []) callback();
      },
    };
    scope.familyBindings.set(result, bindings);
    return result;
  }
  const unread = family(false),
    localUnread = family(false);
  const activity = family((ids) => {
    assert.ok(Array.isArray(ids));
    return ['idle'];
  });
  const localActivity = family('idle'),
    waiting = family(null);
  const titles = family({ liveTitle: null, summaryTitle: null });
  const entries = new Map();
  const catalog = {
    value: legacy
      ? { entriesByKey: entries, entries: [] }
      : { keys: [], read: (key) => entries.get(key) },
  };
  const exports = {
    status: { unread, activity },
    local: { unread: localUnread },
    activity: { activity: localActivity },
    waiting: { waiting },
    titles: { titles },
    catalog: {
      snapshot: {
        kind: 'readable',
        scope: { id: scopeId },
        resolve: () => catalog,
      },
      subscribe(scope, callback) {
        scope.titleListeners.add(callback);
        return () => scope.titleListeners.delete(callback);
      },
    },
  };
  const require = (id) => exports[id];
  if (legacy) delete exports.catalog.subscribe;
  require.m = {
    status: legacy
      ? 'exports({unread:()=>u});u=(0,s.family)(scope,(id,{get})=>entry.asyncStatus===Status.UNREAD);'
      : 'exports({},{unread:u,activity:a});g=(0,s.family)(scope,(id,{get})=>entry.asyncStatus===Status.UNREAD);u=(0,s.family)(scope,(id,{get})=>!0===get(g,id));a=(0,s.family)(scope,(ids,{get})=>ids.map(id=>({working:"active-async-turn"===get(status,id)})));',
    local:
      'exports({unread:()=>u});u=(0,s.family)(scope,id=>{switch(kind){case"local":return state.summary.hasUnreadTurn;}return {fallbackRootUnread:false}});',
    activity:
      'exports({activity:a});a=(0,s.family)(scope,id=>({hasInProgressOwnedWork:owned,latestTurnHasSystemError:error,threadRuntimeStatus:status}));',
    waiting:
      'exports({waiting:w});w=(0,s.family)(scope,id=>({mcpServerElicitationKind:kind,pendingRequestType:type,blocking:!0}));',
    titles:
      'exports({titles:t});t=(0,s.family)(scope,id=>({hasConversation:true,liveTitle:title,summaryTitle:summary}));',
    catalog: legacy
      ? '({entriesByConversationId:new Map,entriesByKey:new Map})'
      : '({titleListeners:new Set,ambiguousConversationIds:new Set})',
  };
  if (legacy)
    require.m.status +=
      'exports({activity:()=>a});a=(0,s.family)(scope,(ids,{get})=>ids.map(id=>({working:"active-async-turn"===get(status,id)})));';
  const directory = await mkdtemp(join(tmpdir(), 'rail-status-'));
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
  const modulePath = join(directory, 'entry.mjs');
  await writeFile(modulePath, 'export const __webpack_require__ = globalThis.__railStatusFixture;');
  const chain = new Map([[scopeId, scope]]);
  const template = {
    __reactFiberFixture: {
      dependencies: { firstContext: { memoizedValue: chain } },
    },
  };
  const globals = {
    __railStatusFixture: require,
    document: {
      scripts: [{ type: 'module', src: pathToFileURL(modulePath).href }],
    },
    location: { origin: 'file://' },
  };
  const previous = new Map();
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const controller = new AbortController();
  let pins = [];
  const status = createSessionStatus({
    getPins: () => pins,
    getTemplate: () => template,
    schedule: () => scheduled++,
    signal: controller.signal,
  });
  t.after(async () => {
    controller.abort();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    await rm(directory, { recursive: true, force: true });
  });
  status.syncUnread([]);
  for (let attempt = 0; !scheduled && attempt < 100; attempt++)
    await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(scheduled, 'Runtime discovery must finish.');
  return {
    status,
    controller,
    unread,
    localUnread,
    activity,
    localActivity,
    waiting,
    titles,
    get scheduled() {
      return scheduled;
    },
    get retained() {
      return retained;
    },
    get subscriptions() {
      return [...listeners.values()].reduce((sum, set) => sum + set.size, titleListeners.size);
    },
    sync(next) {
      pins = next;
      status.syncUnread([]);
      status.syncTitles();
      status.syncActivity();
    },
    rename(values, { titleOnly = false } = {}) {
      entries.clear();
      for (const entry of values) entries.set(`${entry.hostId}\0${entry.threadId}`, entry);
      if (legacy) catalog.value.entries = values;
      else catalog.value.keys = [...entries.keys()];
      for (const callback of titleOnly ? titleListeners : listeners.get(catalog) || []) callback();
    },
  };
}

const local = {
  key: 'local-pin',
  kind: 'local',
  id: 'local:example',
  hostId: 'local',
};
const remote = { ...local, key: 'remote-pin', hostId: 'ssh:test-host' };
const chatgpt = { key: 'chatgpt-pin', kind: 'chatgpt', id: 'chatgpt-example' };

for (const legacy of [false, true])
  test(`native status subscriptions without sidebar rows (${legacy ? 'older' : 'current'} contracts)`, async (t) => {
    const f = await fixture(t, { legacy });
    f.sync([local, remote, chatgpt]);
    assert.equal(f.status.isUnread(chatgpt), false);
    f.unread.publish(chatgpt.id, true);
    assert.equal(f.status.isUnread(chatgpt), true);
    f.activity.publish([chatgpt.id], ['active']);
    assert.equal(f.status.isWorking(chatgpt), true);
    f.activity.publish([chatgpt.id], ['idle']);
    assert.equal(f.status.isWorking(chatgpt), false);
    f.unread.publish(chatgpt.id, false);
    assert.equal(f.status.isUnread(chatgpt), false);
    const remoteParameter = {
      conversationId: 'example',
      hostId: remote.hostId,
    };
    f.localActivity.publish(remoteParameter, 'loading');
    assert.equal(f.status.isWorking(remote), true);
    assert.equal(f.status.isWorking(local), false, 'Activity must retain host identity.');
    for (const kind of ['input', 'approval']) {
      f.waiting.publish(remoteParameter, { kind });
      assert.equal(f.status.isWorking(remote), false);
    }
    f.waiting.publish(remoteParameter, null);
    assert.equal(f.status.isWorking(remote), true);
    for (const value of ['idle', 'error']) {
      f.localActivity.publish(remoteParameter, value);
      assert.equal(f.status.isWorking(remote), false);
    }
    f.titles.publish(
      { hostId: remote.hostId, threadId: 'example' },
      { liveTitle: 'Remote rename', summaryTitle: 'Old title' },
    );
    assert.equal(f.status.liveTitle(remote), 'Remote rename');
    assert.equal(f.status.liveTitle(local), null);
    const entry = {
      threadId: chatgpt.id,
      hostId: 'cloud',
      sourceKind: 'chatgpt',
      displayTitle: 'Cloud rename',
    };
    f.rename([entry]);
    assert.equal(f.status.liveTitle(chatgpt), 'Cloud rename');
    if (!legacy) {
      const before = f.scheduled;
      f.rename([{ ...entry, displayTitle: 'CLOUD RENAME' }], {
        titleOnly: true,
      });
      assert.ok(f.scheduled > before, 'Title-only changes must schedule a refresh.');
      assert.equal(f.status.liveTitle(chatgpt), 'CLOUD RENAME');
    }
    f.rename([entry, { ...entry, hostId: 'another-cloud' }]);
    assert.equal(
      f.status.liveTitle(chatgpt),
      null,
      'Ambiguous metadata must not overwrite a saved title.',
    );
    f.sync([]);
    assert.equal(f.retained, 0);
    assert.equal(f.subscriptions, 0, 'Unpinning the last chat releases all subscriptions.');
    f.sync([local, remote, chatgpt]);
    assert.ok(f.retained > 0);
    f.controller.abort();
    assert.equal(f.retained, 0);
    assert.equal(f.subscriptions, 0, 'Disabling the mod releases subscriptions independently.');
    const disposed = f.scheduled;
    f.unread.publish(chatgpt.id, true);
    f.rename([entry], { titleOnly: true });
    assert.equal(f.scheduled, disposed, 'Disposed subscriptions must not update pins.');
  });
