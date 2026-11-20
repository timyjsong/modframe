import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { entryName } from "./pins.mjs";
import { modPreferences } from "./mods.mjs";
import { listRemoteChats } from "./desktop-catalog.mjs";

async function testProfiles(t) {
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
        env: {
          DESKTOP_MODS_DATA: path.join(
            root,
            profile,
            "plugins",
            "data",
            "agent-plugins",
            "rail-entry",
          ),
        },
        stderr: "ignore",
      }),
    );
    t.after(() => client.close());
    return client;
  }

  return { root, connect };
}

test("saved chats are private to the profile and survive a server restart", async (t) => {
  const { connect } = await testProfiles(t);
  const id = "00000000-0000-4000-a000-000000000001";
  const entry = entryName(id);
  const save = (client, link, title) =>
    client.callTool({ name: "save_pin", arguments: { link, title } });
  const list = async (client) => (await client.listTools()).tools;
  const first = await connect("one");
  assert.ok(
    !(await list(first)).some((tool) => tool.name === "open_rail_pins"),
  );
  assert.ok((await save(first, id, "Before install")).isError);
  await first.callTool({
    name: "set_mod_installed",
    arguments: { id: "rail-pins", installed: true },
  });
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
  const resolve = (client) =>
    client.callTool({ name: "resolve_pin", arguments: { key: entry } });
  assert.deepEqual((await resolve(restored)).structuredContent, { id });
  assert.ok(tool._meta.ui.resourceUri.includes(entry));
  const anotherId = "00000000-0000-4000-a000-000000000002";
  await save(restored, anotherId, "Another chat");
  const another = (await list(restored)).find(
    (item) => item.name === entryName(anotherId),
  );
  assert.notEqual(another._meta.ui.resourceUri, tool._meta.ui.resourceUri);
  await restored.callTool({ name: "remove_pin", arguments: { id: anotherId } });

  const secondWindow = await connect("one");
  const setEnabled = (client, enabled) =>
    client.callTool({
      name: "set_mod_enabled",
      arguments: { id: "rail-pins", enabled },
    });
  await setEnabled(restored, false);
  assert.ok((await resolve(restored)).isError);
  assert.ok((await list(restored)).some((item) => item.name === "open_mods"));
  assert.ok(
    !(await list(restored)).some(
      (item) => item.name === entry || item.name === "open_chat_pin",
    ),
  );
  assert.ok(
    (await secondWindow.callTool({ name: entry, arguments: {} })).isError,
  );
  assert.ok(
    (await secondWindow.callTool({ name: "remove_pin", arguments: { id } }))
      .isError,
  );
  const disabledWindow = await connect("one");
  assert.ok(!(await list(disabledWindow)).some((item) => item.name === entry));
  const otherProfile = await other.callTool({
    name: "list_mods",
    arguments: {},
  });
  assert.equal(otherProfile.structuredContent.mods[0].installed, false);
  await setEnabled(restored, true);
  const install = (value) =>
    restored.callTool({
      name: "set_mod_installed",
      arguments: { id: "rail-pins", installed: value },
    });
  await install(false);
  assert.ok((await resolve(secondWindow)).isError);
  assert.ok(
    (
      await secondWindow.callTool({
        name: "set_mod_enabled",
        arguments: { id: "rail-pins", enabled: true },
      })
    ).isError,
  );
  await install(true);
  assert.ok(
    (await list(restored)).some((tool) => tool.name === "open_rail_pins"),
  );
  await restored.callTool({
    name: "set_rail_chat_action",
    arguments: { show: false },
  });
  assert.ok(
    !(await list(restored)).some((tool) => tool.name === "open_chat_pin"),
  );
  assert.ok(
    (await list(restored)).some((tool) => tool.name === "open_rail_pins"),
  );
  assert.deepEqual((await resolve(restored)).structuredContent, { id });
  assert.equal(
    (await restored.callTool({ name: entry, arguments: {} })).structuredContent
      .id,
    id,
  );
  await restored.callTool({ name: "remove_pin", arguments: { id } });
  assert.ok((await resolve(secondWindow)).isError);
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
test("each installed mod owns an independent enabled preference", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "desktop-mods-settings-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const installed = [{ id: "first" }, { id: "second" }];
  const settings = modPreferences(root, installed);
  settings.setInstalled("first", true);
  settings.setInstalled("second", true);
  settings.setEnabled("first", false);
  settings.setEnabled("second", false);
  settings.setEnabled("first", true);
  assert.deepEqual(
    modPreferences(root, installed)
      .list()
      .map((m) => m.enabled),
    [true, false],
  );
  assert.throws(() => settings.setEnabled("../missing", false));
  settings.setInstalled("first", false);
  assert.deepEqual(
    settings.list().map((m) => m.installed),
    [false, true],
  );
});

test("upgrades preserve existing pins and explicit disablement without auto-installing on a fresh profile", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "desktop-mods-upgrade-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const state = () => modPreferences(root).list()[0];
  assert.equal(state().installed, false);
  await mkdir(path.join(root, "pins"));
  assert.equal(state().enabled, true);
  modPreferences(root).setEnabled("rail-pins", false);
  assert.equal(state().installed, true);
  assert.equal(state().enabled, false);
  modPreferences(root).setInstalled("rail-pins", false);
  assert.equal(state().installed, false);
  modPreferences(root).setInstalled("rail-pins", true);
  assert.equal(state().enabled, false);
});

test("SSH pins retain their host when IDs collide or the plugin restarts", async (t) => {
  const { root, connect } = await testProfiles(t);
  const client = await connect("one");
  await client.callTool({
    name: "set_mod_installed",
    arguments: { id: "rail-pins", installed: true },
  });
  const id = "00000000-0000-4000-a000-000000000001";
  const { DatabaseSync } = await import("node:sqlite");
  const profile = path.join(root, "one");
  await mkdir(path.join(profile, "sqlite"), { recursive: true });
  const db = new DatabaseSync(path.join(profile, "sqlite", "codex.db"));
  const remote = "ssh:work+example",
    otherRemote = "ssh:lab/example";
  try {
    db.exec(`CREATE TABLE local_thread_catalog_hosts (host_id TEXT, host_kind TEXT);
      CREATE TABLE local_thread_catalog (thread_id TEXT, host_id TEXT, display_title TEXT, source_updated_at REAL, missing_candidate INTEGER, source_kind TEXT);`);
    const host = db.prepare(
      "INSERT INTO local_thread_catalog_hosts VALUES (?, ?)",
    );
    for (const key of [remote, otherRemote]) host.run(key, "ssh");
    host.run("local", "local");
    host.run("cloud", "chatgpt");
    const add = db.prepare(
      "INSERT INTO local_thread_catalog VALUES (?, ?, ?, 4, ?, 'vscode')",
    );
    for (const key of [remote, otherRemote, "local", "cloud"])
      add.run(id, key, "Exact % match", 0);
    for (let i = 0; i < 32; i++)
      add.run(
        "00000000-0000-4000-a000-" + String(i + 10).padStart(12, "0"),
        remote,
        "Example",
        0,
      );
    add.run("00000000-0000-4000-a000-000000000099", remote, "Deleted", 1);
  } finally {
    db.close();
  }
  const remoteCall = (name, args = {}, meta) =>
    client.callTool({ name, arguments: args, _meta: meta });
  await remoteCall("save_pin", { link: id, title: "Local example" });
  const search = await remoteCall("find_chats", { source: "ssh", query: "%" });
  assert.deepEqual(
    search.structuredContent.chats.map((c) => c.hostId).sort(),
    [remote, otherRemote].sort(),
  );
  const firstPage = await listRemoteChats(profile, "");
  const secondPage = await listRemoteChats(profile, "", firstPage.nextCursor);
  assert.equal(firstPage.chats.length, 30);
  assert.equal(secondPage.nextCursor, null);
  assert.equal(
    new Set(
      [...firstPage.chats, ...secondPage.chats].map((c) =>
        entryName(c.id, c.hostId),
      ),
    ).size,
    34,
  );
  const current = await remoteCall("open_chat_pin", {}, { threadId: id });
  assert.equal(
    current.structuredContent.current,
    null,
    "Ambiguous current chat must use the picker",
  );
  const unique = firstPage.chats.find((c) => c.id !== id);
  const remotePanel = await remoteCall(
    "open_chat_pin",
    {},
    { threadId: unique.id },
  );
  assert.deepEqual(remotePanel.structuredContent.current, unique);
  assert.ok(
    (
      await remoteCall(
        "save_chat",
        { id: unique.id, hostId: otherRemote, fromCurrentChat: true },
        { threadId: unique.id },
      )
    ).isError,
  );
  assert.ok(
    (
      await remoteCall(
        "save_chat",
        { id: unique.id, hostId: unique.hostId, fromCurrentChat: true },
        { threadId: unique.id },
      )
    ).structuredContent,
  );
  await remoteCall("remove_pin", { id: unique.id, hostId: unique.hostId });
  assert.ok((await remoteCall("save_chat", { id, hostId: "cloud" })).isError);
  for (const hostId of [remote, otherRemote]) {
    await remoteCall("save_chat", { id, hostId });
    assert.deepEqual(
      (await remoteCall("resolve_pin", { key: entryName(id, hostId) }))
        .structuredContent,
      { id, hostId },
    );
  }
  const reopened = await connect("one");
  assert.deepEqual(
    (await reopened.callTool({ name: entryName(id, remote), arguments: {} }))
      .structuredContent,
    { id, hostId: remote },
  );
  await remoteCall("remove_pin", { id, hostId: otherRemote });
  assert.ok(
    (await remoteCall("resolve_pin", { key: entryName(id, otherRemote) }))
      .isError,
  );
  assert.deepEqual(
    (await remoteCall(entryName(id, remote))).structuredContent,
    { id, hostId: remote },
  );
  await remoteCall("remove_pin", { id, hostId: remote });
  assert.deepEqual((await remoteCall(entryName(id))).structuredContent, { id });
});
