import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { pinStore } from "./pins.mjs";
import { modPreferences } from "./mods.mjs";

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

test("only Mod Manager appears in Explore throughout the mod lifecycle", async (t) => {
  const { root, connect } = await testProfiles(t);
  const data = path.join(
    root,
    "one",
    "plugins",
    "data",
    "agent-plugins",
    "rail-entry",
  );
  const oldPins = pinStore(path.join(data, "pins"));
  const id = "00000000-0000-4000-a000-000000000001";
  oldPins.save(id, "Local example");
  oldPins.save(id, "Remote example", "ssh:example");
  const client = await connect("one");
  const entries = async () =>
    (await client.listTools()).tools
      .filter((t) =>
        t._meta?.["openai/ui"]?.entrypoints?.some((e) => e.type === "global"),
      )
      .map((t) => t.title);
  for (const [name, args] of [
    ["set_mod_installed", { installed: false }],
    ["set_mod_installed", { installed: true }],
    ["set_mod_enabled", { enabled: false }],
    ["set_mod_enabled", { enabled: true }],
  ]) {
    assert.ok(
      !(
        await client.callTool({ name, arguments: { id: "rail-pins", ...args } })
      ).isError,
    );
    assert.deepEqual(await entries(), ["Mod Manager"]);
  }
  assert.equal(oldPins.list().length, 2);
});
