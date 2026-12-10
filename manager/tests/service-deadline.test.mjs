import assert from "node:assert/strict";
import { test } from "node:test";
import net from "node:net";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { setImmediate as turn } from "node:timers/promises";
import { connectService } from "../service-client.mjs";
import { jsonLines } from "../service-protocol.mjs";
import { MOD_OPERATION_TIMEOUT_MS } from "../timeouts.mjs";

test(
  "client waits for replacement recovery and still bounds an unanswered operation",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "manager-deadline-"));
    const descriptor = {
      schema: 1,
      pid: process.pid,
      endpoint: `\\\\.\\pipe\\mod-manager-service-${randomUUID()}`,
      token: "0".repeat(64),
    };
    let peer, nextRequest;
    const server = net.createServer((socket) => {
      peer = socket;
      socket.setEncoding("utf8");
      socket.on(
        "data",
        jsonLines((request) => {
          if (request.operation === "snapshot")
            socket.write(
              JSON.stringify({
                id: request.id,
                value: { mods: [], issues: [] },
              }) + "\n",
            );
          else nextRequest(request);
        }),
      );
    });
    let client;
    t.after(async () => {
      t.mock.timers.reset();
      client?.disconnect();
      peer?.destroy();
      await new Promise((resolve) => server.close(resolve));
      assert.equal(path.dirname(root), path.resolve(tmpdir()));
      await rm(root, { recursive: true, force: true, maxRetries: 5 });
    });
    await new Promise((resolve) => server.listen(descriptor.endpoint, resolve));
    await writeFile(
      path.join(root, "service.json"),
      JSON.stringify(descriptor),
    );
    client = await connectService(root);
    for (const terminal of [
      "Previous package restored.",
      "Previous package selected but could not activate.",
    ]) {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      const received = new Promise((resolve) => {
        nextRequest = resolve;
      });
      let settled = false;
      const outcome = client.install("synthetic-mod").then(
        () => {
          settled = true;
          return "success";
        },
        (error) => {
          settled = true;
          return error.message;
        },
      );
      const request = await received;
      // A failed native candidate plus recovery can take 52s; a failed recovery
      // also needs its final 3s cleanup. No real worker or wall-clock wait is used.
      t.mock.timers.tick(34000);
      await turn();
      assert.equal(settled, false);
      t.mock.timers.tick(21000);
      await turn();
      assert.equal(settled, false);
      peer.write(JSON.stringify({ id: request.id, error: terminal }) + "\n");
      assert.equal(await outcome, terminal);
      t.mock.timers.reset();
    }
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const received = new Promise((resolve) => {
      nextRequest = resolve;
    });
    const timeout = assert.rejects(
      client.install("synthetic-mod"),
      /did not respond/,
    );
    await received;
    t.mock.timers.tick(MOD_OPERATION_TIMEOUT_MS);
    await timeout;
  },
);
