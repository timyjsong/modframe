import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { runMod } from "../worker-host.mjs";

const workerUrl = (source) =>
  new URL("data:text/javascript," + encodeURIComponent(source));

test("slow worker readiness does not consume the mod execution budget", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "manager-worker-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const entry = path.join(root, "mod.mjs");
  await writeFile(entry, "export function activate() {}");
  const source = `await new Promise(resolve => setTimeout(resolve, 600));
    await import(${JSON.stringify(new URL("../mod-worker.mjs", import.meta.url).href)});`;
  const worker = runMod({
    workerUrl: workerUrl(source),
    workerStartupTimeoutMs: 5000,
    timeoutMs: 200,
    entry,
    capabilities: {},
    settings: {},
    onFailure() {},
  });
  t.after(() => worker.stop());
  await worker.ready;
});

test("a worker that never becomes ready times out without a cleanup wait", async (t) => {
  const startup = [];
  const worker = runMod({
    workerUrl: workerUrl("setInterval(() => {}, 1000);"),
    workerStartupTimeoutMs: 100,
    timeoutMs: 5000,
    onProgress: (value) => startup.push(value.phase),
    onFailure() {},
  });
  t.after(() => worker.stop());
  await assert.rejects(worker.ready, /worker startup timed out/);
  const before = performance.now();
  await worker.stop();
  assert.ok(
    performance.now() - before < 2000,
    "No mod cleanup is needed before readiness.",
  );
  assert.deepEqual(startup, ["worker-start", "failed"]);
});

test("canceling bootstrap settles readiness and prevents a later activation", async (t) => {
  const startup = [];
  const worker = runMod({
    workerUrl: workerUrl(`import {parentPort} from 'node:worker_threads';
      setTimeout(() => parentPort.postMessage({type:'ready'}), 400);`),
    workerStartupTimeoutMs: 5000,
    timeoutMs: 1000,
    onProgress: (value) => startup.push(value.phase),
    onFailure() {
      assert.fail("Cancellation must not report a mod failure.");
    },
  });
  t.after(() => worker.stop());
  const canceled = assert.rejects(worker.ready, /activation canceled/);
  await worker.stop();
  await canceled;
  assert.deepEqual(startup, ["worker-start"]);
});

test("late success cannot replace a timeout result", async (t) => {
  const startup = [];
  const worker = runMod({
    workerUrl: workerUrl(`import {parentPort} from 'node:worker_threads';
      parentPort.on('message', message => {
        if (message.type === 'activate') setTimeout(() => {
          parentPort.postMessage({type:'phase',phase:'mod-activate'});
          parentPort.postMessage({type:'active'});
        }, 400);
        if (message.type === 'stop') parentPort.postMessage({type:'stopped',error:''});
      });
      parentPort.postMessage({type:'ready'});`),
    workerStartupTimeoutMs: 5000,
    timeoutMs: 100,
    onProgress: (value) => startup.push(value.phase),
    onFailure() {},
  });
  t.after(() => worker.stop());
  await assert.rejects(worker.ready, /Mod activation timed out/);
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.deepEqual(startup, ["worker-start", "worker-ready", "failed"]);
});

test("native mounting receives its bounded allowance inside mod activation", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "manager-ui-start-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const endpoint =
    process.platform === "win32"
      ? `\\\\.\\pipe\\manager-ui-start-test-${randomUUID()}`
      : path.join(root, "native.sock");
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.once("close", () => sockets.delete(socket));
    socket.once("data", () =>
      setTimeout(() => socket.write('{"ok":true}\n'), 600),
    );
  });
  await new Promise((resolve) => server.listen(endpoint, resolve));
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  const entry = path.join(root, "mod.mjs");
  await writeFile(
    entry,
    "export async function activate({capabilities}) { await capabilities['app.ui'].mount('renderer.js'); }",
  );
  let startup;
  const worker = runMod({
    workerUrl: new URL("../mod-worker.mjs", import.meta.url),
    workerStartupTimeoutMs: 5000,
    timeoutMs: 200,
    entry,
    capabilities: { "app.ui": { endpoint, token: "synthetic" } },
    settings: {},
    onProgress(value) {
      startup = value;
    },
    onFailure() {},
  });
  t.after(() => worker.stop());
  await worker.ready;
  assert.equal(startup.phase, "active");
  assert.ok(
    startup.timings["native-ui-ready"] - startup.timings["native-ui-start"] >=
      500,
  );
  await worker.stop();
  assert.equal(
    sockets.size,
    0,
    "Stopping the mod must release its UI connection.",
  );
});
