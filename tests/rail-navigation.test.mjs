import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openChatInHome } from '../mods/rail-pins/native-navigation.js';

function host(t, { withHome = true } = {}) {
  const plugins = {
    id: 'plugins-root',
    destinationId: 'builtin:customize',
    entries: ['/skills'],
  };
  const home = {
    id: 'home-root',
    destinationId: 'builtin:home',
    entries: ['/local/previous'],
  };
  const navigation = {
    active: plugins,
    roots: withHome ? [plugins, home] : [plugins],
    createRoot(destinationId) {
      return { id: 'new-home-root', destinationId, entries: [] };
    },
    visit(destination, open) {
      this.pending = destination;
      try {
        return open();
      } finally {
        this.pending = undefined;
      }
    },
  };
  const context = { memoizedValue: navigation };
  const element = {
    __reactFiberFixture: { dependencies: { firstContext: context } },
  };
  const router = {
    navigate(path) {
      const target = navigation.pending?.target ?? navigation.active;
      if (!navigation.roots.includes(target)) navigation.roots.push(target);
      target.entries.push(path);
      navigation.active = target;
      return Promise.resolve();
    },
  };
  context.next = { memoizedValue: { router, basename: '/' } };
  const document = { querySelector: () => element };
  for (const [key, value] of Object.entries({ document })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    });
  }
  return { navigation, plugins, home, element, context, router };
}

test('pinned routes belong to Home and retain their chat and host identity', async (t) => {
  const { navigation, plugins, home } = host(t);
  const routes = [
    '/local/example',
    '/local/example?hostId=ssh%3Atest-host',
    '/c/example',
    '/tasks/example',
  ];
  for (const route of routes) {
    navigation.active = plugins;
    assert.equal(await openChatInHome(route), true);
    assert.equal(navigation.active, home);
    assert.equal(home.entries.at(-1), route);
    assert.equal(navigation.pending, undefined);
  }
  assert.deepEqual(plugins.entries, ['/skills']);
  assert.deepEqual(home.entries, ['/local/previous', ...routes]);
  assert.equal(navigation.roots.length, 2);
});

test('opening a pin can create Home without replacing another destination', async (t) => {
  const { navigation, plugins } = host(t, { withHome: false });
  assert.equal(await openChatInHome('/local/example'), true);
  assert.equal(navigation.active.destinationId, 'builtin:home');
  assert.deepEqual(navigation.active.entries, ['/local/example']);
  assert.deepEqual(plugins.entries, ['/skills']);
  assert.equal(navigation.roots.length, 2);
});

test('changed navigation contracts leave the current page untouched', async (t) => {
  const { navigation, plugins, context, element } = host(t);
  context.memoizedValue = { ...navigation, visit: undefined };
  assert.equal(await openChatInHome('/local/example'), false);
  context.memoizedValue = navigation;
  context.next.memoizedValue.router = {};
  assert.equal(await openChatInHome('/local/example'), false);
  delete element.__reactFiberFixture;
  assert.equal(await openChatInHome('/local/example'), false);
  assert.equal(navigation.active, plugins);
  assert.deepEqual(plugins.entries, ['/skills']);
});

test('router errors release the pending Home visit', async (t) => {
  const { navigation, plugins, router } = host(t);
  router.navigate = () => Promise.reject(Error('Route unavailable'));
  await assert.rejects(openChatInHome('/local/example'), /Route unavailable/);
  assert.equal(navigation.pending, undefined);
  assert.equal(navigation.active, plugins);
});
