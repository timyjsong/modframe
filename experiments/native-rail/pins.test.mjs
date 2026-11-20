import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { entryName } from "./pins.mjs";

test("saved chats are private to the profile and survive a server restart", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "desktop-mods-pins-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function connect(profile) {
    const client = new Client({ name: "pin-test", version: "1" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [
          fileURLToPath(
            new URL("./plugins/rail-entry/dist/server.cjs", import.meta.url),
          ),
        ],
        env: { DESKTOP_MODS_DATA: path.join(root, profile) },
        stderr: "ignore",
      }),
    );
    t.after(() => client.close());
    return client;
  }

  const id = "00000000-0000-4000-a000-000000000001";
  const entry = entryName(id);
  const save = (client, link, title) =>
    client.callTool({ name: "save_pin", arguments: { link, title } });
  const list = async (client) => (await client.listTools()).tools;
  const first = await connect("one");
  const panel = (await list(first)).find(
    (item) => item.name === "open_chat_pin",
  );
  assert.deepEqual(panel._meta["openai/ui"].entrypoints, [{ type: "thread" }]);
  assert.equal(
    (await first.callTool({ name: panel.name, arguments: {} }))
      .structuredContent.current,
    null,
  );
  const moved = await first.callTool({
    name: "save_chat",
    arguments: { id, fromCurrentChat: true },
    _meta: { threadId: "00000000-0000-4000-a000-000000000002" },
  });
  assert.equal(moved.isError, true);
  assert.deepEqual(
    (await first.callTool({ name: "list_pins", arguments: {} }))
      .structuredContent.pins,
    [],
  );
  for (const invalid of [
    "https://example.test/" + id,
    "../" + id,
    "codex://threads/" + id + "?q=x",
  ]) {
    assert.ok((await save(first, invalid, "Example")).isError);
  }
  assert.ok((await save(first, id, "  ")).isError);
  assert.deepEqual(
    (await save(first, "codex://threads/" + id, " Example ")).structuredContent
      .pins,
    [{ id, title: "Example" }],
  );
  assert.deepEqual((await save(first, id, "New name")).structuredContent.pins, [
    { id, title: "New name" },
  ]);
  const tool = (await list(first)).find((item) => item.name === entry);
  assert.equal(tool.title, "New name");
  assert.deepEqual(tool._meta.ui.visibility, ["app"]);
  assert.equal(tool._meta["openai/ui"].entrypoints[0].type, "global");
  assert.equal(
    (
      await first.readResource({ uri: tool._meta.ui.resourceUri })
    ).contents[0].text.includes(id),
    false,
  );
  await first.close();

  const restored = await connect("one");
  const other = await connect("two");
  assert.equal(
    (await list(other)).some((item) => item.name === entry),
    false,
  );
  const open = await restored.callTool({ name: entry, arguments: {} });
  assert.equal(open.structuredContent.id, id);
  assert.ok(Number.isFinite(open.structuredContent.selectedAt));

  const secondWindow = await connect("one");
  await restored.callTool({ name: "remove_pin", arguments: { id } });
  assert.equal(
    (await list(restored)).some((item) => item.name === entry),
    false,
  );
  assert.ok(
    (await secondWindow.callTool({ name: entry, arguments: {} })).isError,
  );
  assert.deepEqual(
    (await secondWindow.callTool({ name: "list_pins", arguments: {} }))
      .structuredContent.pins,
    [],
  );
});
