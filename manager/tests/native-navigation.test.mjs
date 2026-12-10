import assert from "node:assert/strict";
import { test } from "node:test";
import { connectNativeNavigation } from "../ui/native-navigation.mjs";

test("native navigation accepts only its parent channel and restores fallback on disconnect", () => {
  const callbacks = new Map(),
    received = [],
    sent = [],
    models = [];
  const host = {
    parent: { postMessage: (message) => sent.push(message) },
    addEventListener: (name, callback) => callbacks.set(name, callback),
    removeEventListener: (name) => callbacks.delete(name),
  };
  let navigation, subscriber;
  const dashboard = {
    connectNavigation: (handler) => {
      navigation = handler;
    },
    navigate: (value) => received.push(value),
    model: () => ({ installed: [{ id: "sample", name: "Sample" }] }),
    subscribe: (listener) => {
      subscriber = listener;
      return () => {
        subscriber = null;
      };
    },
  };
  const port = {
    postMessage: (value) => models.push(value),
    close() {
      this.closed = true;
    },
  };
  const stop = connectNativeNavigation(dashboard, host);
  const message = (data, source = host.parent, ports = []) =>
    callbacks.get("message")({ data, source, ports });
  assert.equal(sent[0].type, "mod-manager-page-relay-v1:ready");
  message({ type: "mod-manager-page-relay-v1" }, {}, [port]);
  assert.equal(navigation, undefined);
  message({ type: "mod-manager-page-relay-v1:probe" });
  assert.equal(sent.length, 2);
  message({ type: "mod-manager-page-relay-v1" }, host.parent, [port]);
  assert.equal(models[0].installed[0].name, "Sample");
  navigation({ page: "diagnostics" });
  assert.deepEqual(models.at(-1), {
    type: "request-navigation",
    page: "diagnostics",
  });
  port.onmessage({
    data: { type: "navigate", page: "library", mod: "sample" },
  });
  assert.equal(received[0].mod, "sample");
  subscriber();
  assert.equal(models.at(-1).type, "model");
  port.onmessage({ data: { type: "disconnect" } });
  assert.equal(navigation, null);
  assert.equal(subscriber, null);
  assert.equal(port.closed, true);
  stop();
  assert.equal(callbacks.size, 0);
});
