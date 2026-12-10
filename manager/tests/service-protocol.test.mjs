import assert from "node:assert/strict";
import { test } from "node:test";
import net from "node:net";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { connectService } from "../service-client.mjs";
import {
  jsonLines,
  responseFrames,
  collectResponse,
} from "../service-protocol.mjs";

test("catalog responses preserve the snapshot across bounded UTF-8 frames", () => {
  const value = {
    version: "1.0.0",
    importedId: "fixture",
    capabilities: [],
    mods: Array.from({ length: 40 }, (_, id) => ({
      id,
      name: "Example module",
      description: "Library item: \u2713".repeat(5),
    })),
    issues: Array.from({ length: 12 }, (_, id) => `Unavailable fixture ${id}`),
  };
  const limit = 512;
  const frames = [...responseFrames(7, value, limit)];
  assert.ok(frames.length > 3);
  for (const frame of frames) assert.ok(Buffer.byteLength(frame) <= limit);
  const entry = {};
  const results = [];
  const receive = jsonLines(
    (frame) => results.push(collectResponse(entry, frame)),
    limit,
  );
  // A socket read can contain many complete frames and exceed one frame's cap.
  const wire = frames.join("");
  receive(wire.slice(0, 20));
  receive(wire.slice(20));
  assert.ok(results.slice(0, -1).every((result) => result.done === false));
  assert.deepEqual(results.at(-1), { done: true, value });
});

test("compact responses remain compatible and streaming errors reject the request", () => {
  assert.deepEqual(
    [...responseFrames(1, { ok: true })],
    ['{"id":1,"value":{"ok":true}}\n'],
  );
  assert.deepEqual(collectResponse({}, { value: { ok: true } }), {
    done: true,
    value: { ok: true },
  });
  const entry = {};
  collectResponse(entry, { more: true, value: { mods: [], issues: [] } });
  assert.throws(
    () => collectResponse(entry, { error: "Catalog unavailable." }),
    /Catalog unavailable/,
  );
  assert.throws(() => collectResponse({}, { complete: true }), /Incomplete/);
  assert.throws(
    () => collectResponse({}, { more: true, field: "mods", items: [] }),
    /collection/,
  );
});

test("the frame limit applies to complete and partial UTF-8 records", () => {
  const receive = jsonLines(() => {}, 32);
  assert.throws(
    () =>
      receive(
        JSON.stringify("ordinary text exceeding the small test limit") + "\n",
      ),
    /size limit/,
  );
  assert.throws(
    () => jsonLines(() => {}, 8)("\u2713\u2713\u2713"),
    /size limit/,
  );
  assert.throws(
    () => [...responseFrames(1, { text: "x".repeat(64) }, 32)],
    /size limit/,
  );
});

test(
  "the client reconnects and reassembles a legitimate catalog larger than one frame",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "manager-catalog-"));
    const descriptor = {
      schema: 1,
      pid: process.pid,
      endpoint: `\\\\.\\pipe\\mod-manager-service-${randomUUID()}`,
      token: "0".repeat(64),
    };
    const value = {
      mods: Array.from({ length: 180 }, (_, id) => ({
        id: `example-${id}`,
        name: "Example mod",
        details: "Description. ".repeat(220),
        releaseNotes: "Release notes. ".repeat(250),
      })),
      issues: [],
      version: "1.0.0",
    };
    assert.ok(Buffer.byteLength(JSON.stringify(value)) > 1024 * 1024);
    const sockets = new Set();
    const server = net.createServer((socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
      socket.setEncoding("utf8");
      socket.on(
        "data",
        jsonLines((request) => {
          for (const frame of responseFrames(request.id, value))
            socket.write(frame);
        }),
      );
    });
    let client;
    t.after(async () => {
      client?.disconnect();
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
      assert.equal(path.dirname(root), path.resolve(tmpdir()));
      await rm(root, { recursive: true, force: true, maxRetries: 5 });
    });
    await new Promise((resolve) => server.listen(descriptor.endpoint, resolve));
    await writeFile(
      path.join(root, "service.json"),
      JSON.stringify(descriptor),
    );
    for (let attempt = 0; attempt < 2; attempt++) {
      client = await connectService(root);
      assert.deepEqual(await client.snapshot(), value);
      client.disconnect();
    }
  },
);
