import assert from "node:assert/strict";
import { test } from "node:test";
import net from "node:net";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { connectNativeUi } from "../native-ui-client.mjs";
import { installRendererHost } from "../native-renderer.mjs";

test("UI connections reject failed activation and await host cleanup when stopped", async (t) => {
  const endpoint =
    process.platform === "win32"
      ? `\\\\.\\pipe\\mod-manager-test-${randomUUID()}`
      : path.join(tmpdir(), `mod-manager-${randomUUID()}.sock`);
  let cleaned = false;
  const sockets = new Set();
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.once("data", (data) => {
      const request = JSON.parse(data);
      if (request.token !== "test")
        socket.end('{"ok":false,"error":"Rejected"}\n');
      else socket.write('{"ok":true}\n');
    });
    socket.on("end", () => {
      cleaned = true;
      socket.end();
    });
  });
  await new Promise((resolve) => server.listen(endpoint, resolve));
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  await assert.rejects(
    connectNativeUi({ endpoint, token: "bad" }, { role: "mod" }),
    /Rejected/,
  );
  const dispose = await connectNativeUi(
    { endpoint, token: "test" },
    { role: "mod" },
  );
  cleaned = false;
  await dispose();
  assert.equal(cleaned, true);
  await dispose();
});

test("renderer lifetimes isolate cleanup and preserve writes made during a save", async () => {
  const window = {},
    context = {
      window,
      AbortController,
      structuredClone,
      addEventListener() {},
    };
  vm.runInNewContext(`(${installRendererHost.toString()})()`, context);
  const host = window[Symbol.for("mod-manager.native.ui")];
  let first,
    second,
    cleaned = 0;
  await host.mount(
    "first",
    (value) => {
      first = value;
      return () => cleaned++;
    },
    {},
    null,
  );
  await host.mount(
    "second",
    (value) => {
      second = value;
    },
    {},
    { count: 4 },
  );
  first.storage.write({ count: 1 });
  const pending = host.pending("first");
  first.storage.write({ count: 2 });
  host.acknowledge("first", pending.revision);
  assert.equal(host.pending("first").state.count, 2);
  host.dispose("first");
  assert.equal(cleaned, 1);
  assert.throws(() => first.storage.write({ count: 3 }), /stopped/);
  assert.equal(second.storage.read().count, 4);
  assert.equal(second.signal.aborted, false);
  host.clear();
  assert.equal(second.signal.aborted, true);
});
