const { test } = require('node:test');
const assert = require('node:assert/strict');
const { apply, empty, pin, state } = require('./core.cjs');

const localChat = {
  id: 'chat-1',
  kind: 'local',
  hostId: 'local',
  title: 'Chat 1',
  path: '/local/chat-1',
};
const remoteChat = { ...localChat, hostId: 'remote' };

function pinBothChats() {
  const first = apply(empty(), { type: 'put', pin: localChat });
  return apply(first, { type: 'put', pin: remoteChat });
}

test('renaming a pin preserves order and distinguishes chats by host', () => {
  const before = pinBothChats();
  const updated = apply(before, { type: 'put', pin: { ...localChat, title: 'Renamed' } });

  assert.deepEqual(updated.pins, [{ ...before.pins[0], title: 'Renamed' }, before.pins[1]]);
  assert.equal(before.pins[0].title, localChat.title);
});

test('reordering and repeated removal preserve the other host’s pin', () => {
  const before = pinBothChats();
  const [local, remote] = before.pins;
  const moved = apply(before, { type: 'move', key: local.key, index: 1 });
  assert.deepEqual(moved.pins, [remote, local]);

  const removed = apply(moved, { type: 'remove', key: local.key });
  const repeated = apply(removed, { type: 'remove', key: local.key });
  assert.deepEqual(removed.pins, [remote]);
  assert.deepEqual(repeated.pins, [remote]);
});

test('serialized pins retain routes and identity', () => {
  const chat = { ...remoteChat, kind: 'chatgpt', path: '/c/chat-1' };
  const saved = apply(empty(), { type: 'put', pin: chat });
  assert.deepEqual(state(JSON.parse(JSON.stringify(saved))), saved);
});

test('invalid routes, unsupported schemas and unknown operations are rejected', () => {
  for (const path of ['https://bad.example', '//bad.example', 'javascript:alert(1)', '/\\bad.example', '/local/a\n']) {
    assert.throws(() => pin({ ...localChat, path }), /Invalid chat route/);
  }
  assert.throws(() => state({ schema: 2, pins: [] }), /Unsupported pins file/);
  assert.throws(() => apply(empty(), { type: 'execute' }), /Unknown pin operation/);
});
