import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRuntime } from '../framework/runtime.js';

test('a mod that fails during activation releases its resources and can be retried', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (k, v) => values.set(k, v),
  };
  let goodStarts = 0,
    activeResources = 0,
    fail = true;
  const good = {
    id: 'good',
    defaultEnabled: true,
    activate() {
      goodStarts++;
    },
  };
  const flaky = {
    id: 'flaky',
    defaultEnabled: true,
    activate({ signal }) {
      activeResources++;
      signal.addEventListener('abort', () => activeResources--, { once: true });
      if (fail) throw new Error('Missing component');
    },
  };
  const runtime = createRuntime([flaky, good], storage, {});
  assert.equal(activeResources, 0);
  assert.match(runtime.list()[0].error, /Missing component/);
  runtime.setEnabled('flaky', false);
  fail = false;
  runtime.setEnabled('flaky', true);
  runtime.setEnabled('flaky', true);
  assert.equal(activeResources, 1);
  assert.equal(runtime.list()[0].error, '');
  assert.equal(goodStarts, 1);
  runtime.dispose();
  assert.equal(activeResources, 0);
});
