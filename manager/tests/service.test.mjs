import assert from "node:assert/strict";
import { test } from "node:test";
import net from "node:net";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { importPackage } from "../cli.mjs";
import { connectService } from "../service-client.mjs";

test(
  "app runtime survives dashboard clients and stops when its host connection ends",
  { timeout: 20000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "mod-runtime-"));
    const endpoint =
      process.platform === "win32"
        ? `\\\\.\\pipe\\mod-manager-${randomUUID()}`
        : path.join(root, "host.sock");
    let owner;
    const host = net.createServer({ allowHalfOpen: true }, (socket) => {
      owner = socket;
      socket.on("error", () => {});
      socket.once("data", () => socket.write('{"ok":true}\n'));
      socket.once("end", () => socket.end());
    });
    await new Promise((resolve) => host.listen(endpoint, resolve));
    importPackage(
      fileURLToPath(new URL("../fixtures/pulse", import.meta.url)),
      root,
    );
    const child = spawn(
      process.execPath,
      [
        fileURLToPath(
          new URL(
            "../../dist/mod-manager/plugins/mod-manager/dist/service.cjs",
            import.meta.url,
          ),
        ),
      ],
      {
        windowsHide: true,
        stdio: "ignore",
        env: {
          ...process.env,
          MOD_MANAGER_DATA: root,
          MOD_MANAGER_NATIVE_HOST: JSON.stringify({
            endpoint,
            token: "test",
            pid: process.pid,
          }),
        },
      },
    );
    const exited = new Promise((resolve) => child.once("exit", resolve));
    let client;
    t.after(async () => {
      client?.disconnect();
      owner?.destroy();
      if (child.exitCode === null) child.kill();
      await exited;
      host.close();
      assert.equal(path.dirname(root), path.resolve(tmpdir()));
      await rm(root, { recursive: true, force: true, maxRetries: 5 });
    });
    for (const deadline = Date.now() + 6000; Date.now() < deadline;) {
      try {
        client = await connectService(root, process.pid);
        break;
      } catch (error) {
        if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
      }
      await delay(50);
    }
    assert.ok(client, "The app runtime did not start.");
    await client.install("pulse");
    await client.setSettings("pulse", { interval: 100 });
    const data = async () =>
      JSON.parse(await readFile(path.join(root, "data/pulse.json"), "utf8"));
    const before = (await data()).count;
    client.disconnect();
    await delay(400);
    client = await connectService(root, process.pid);
    assert.ok(
      (await data()).count > before,
      "Disconnecting the dashboard stopped the mod.",
    );
    assert.equal((await client.snapshot()).mods[0].status, "active");
    const files = new Map([
      [
        "mod.json",
        Buffer.from(
          JSON.stringify({
            id: "transfer-check",
            name: "Transfer Check",
            version: "1.0.0",
            apiVersion: 1,
            description: "Synthetic transport fixture.",
          }),
        ),
      ],
      ["index.mjs", Buffer.from("export function activate() {}")],
      ["asset.bin", Buffer.alloc(300000, 4)],
    ]);
    const transfer = await client.beginImport(
      [...files].map(([path, bytes]) => ({ path, size: bytes.length })),
    );
    for (const [path, bytes] of files)
      for (let offset = 0; offset < bytes.length; offset += transfer.chunkBytes)
        await client.writeImport({
          token: transfer.token,
          path,
          offset,
          data: bytes
            .subarray(offset, offset + transfer.chunkBytes)
            .toString("base64"),
        });
    const imported = await client.finishImport(transfer.token);
    assert.equal(imported.importedId, "transfer-check");
    assert.equal(
      imported.mods.find((mod) => mod.id === "transfer-check").installed,
      false,
    );
    await client.install("transfer-check");
    assert.equal(
      (await client.snapshot()).mods.find((mod) => mod.id === "pulse").status,
      "active",
    );
    await assert.rejects(
      client.rollback("transfer-check"),
      /No previous package/,
    );
    owner.destroy();
    assert.equal(await exited, 0);
    await assert.rejects(readFile(path.join(root, "runtime.lock")), {
      code: "ENOENT",
    });
    await assert.rejects(readFile(path.join(root, "service.json")), {
      code: "ENOENT",
    });
  },
);
