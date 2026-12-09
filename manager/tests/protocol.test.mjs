import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { importPackage } from "../cli.mjs";
import { iconSvg, managerIcon } from "../ui/icons.mjs";

test("official MCP transport exposes only Modframe globally and generic lifecycle tools", async (t) => {
  const dataRoot = mkdtempSync(path.join(os.tmpdir(), "mod-manager-protocol-"));
  const built = fileURLToPath(
    new URL("../../dist/mod-manager/plugins/mod-manager/", import.meta.url),
  );
  assert.equal(
    existsSync(path.join(built, "native")),
    false,
    "Ordinary distributions must exclude the experimental native adapter.",
  );
  assert.equal(
    existsSync(path.join(built, "dist/event-start.cjs")),
    false,
    "Ordinary distributions must exclude the experimental activation entry.",
  );
  const client = new Client({ name: "platform-test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(built, "dist/server.cjs")],
    cwd: built,
    env: { ...process.env, MOD_MANAGER_DATA: dataRoot },
    stderr: "pipe",
  });
  t.after(async () => {
    await client.close();
    await transport.close();
    rmSync(dataRoot, { recursive: true, force: true, maxRetries: 5 });
  });
  importPackage(
    fileURLToPath(new URL("../fixtures/activation-counter", import.meta.url)),
    dataRoot,
  );
  await client.connect(transport);
  assert.equal(client.getServerVersion().name, "mod-manager");
  const icons = client.getServerVersion().icons;
  assert.equal(icons.length, 1);
  assert.equal(icons[0].mimeType, "image/svg+xml");
  assert.ok(icons[0].src.startsWith("data:image/svg+xml;base64,"));
  const icon = Buffer.from(icons[0].src.split(",")[1], "base64").toString(
    "utf8",
  );
  assert.equal(
    icon,
    iconSvg(managerIcon, 24).replaceAll("currentColor", "#000000"),
    "The selected artwork must be advertised with opaque source geometry.",
  );
  const { tools } = await client.listTools();
  const entries = tools.filter((tool) =>
    tool._meta?.["openai/ui"]?.entrypoints?.some(
      (entry) => entry.type === "global",
    ),
  );
  assert.deepEqual(
    entries.map((tool) => tool.title),
    ["Modframe"],
  );
  assert.equal(entries[0].name, "open_mod_manager");
  assert.equal(
    entries[0]._meta.ui.resourceUri,
    "ui://mod-manager/dashboard.html",
  );
  assert.ok(tools.every((tool) => !tool.name.includes("rail")));
  for (const name of [
    "begin_mod_import",
    "write_mod_import",
    "finish_mod_import",
    "cancel_mod_import",
    "rollback_mod",
  ])
    assert.deepEqual(
      tools.find((tool) => tool.name === name)._meta.ui.visibility,
      ["app"],
    );
  assert.equal(
    tools.find((tool) => tool.name === "rollback_mod").annotations
      .openWorldHint,
    true,
  );
  const installTool = tools.find((tool) => tool.name === "install_mod");
  assert.equal(
    installTool.annotations.destructiveHint,
    true,
    "Trusted mod code can modify existing external data.",
  );
  assert.equal(
    installTool.annotations.openWorldHint,
    true,
    "Mod activation can perform external work.",
  );
  assert.equal(
    installTool.annotations.idempotentHint,
    false,
    "Retrying activation may repeat a mod side effect.",
  );
  const response = await client.callTool({
    name: "install_mod",
    arguments: { id: "activation-counter" },
  });
  assert.equal(response.structuredContent.mods[0].status, "active");
  assert.equal(response.structuredContent.hostHealth.code, "not-included");
  assert.deepEqual(response.structuredContent.hostHealth.affectedMods, []);
  assert.equal(response.structuredContent.hostHealth.testedAppVersion, null);
  const disabled = await client.callTool({
    name: "set_mod_enabled",
    arguments: { id: "activation-counter", enabled: false },
  });
  assert.equal(disabled.structuredContent.mods[0].status, "disabled");
  assert.equal(disabled.structuredContent.hostHealth.code, "not-included");
  const begun = await client.callTool({
    name: "begin_mod_import",
    arguments: { files: [{ path: "mod.json", size: 1 }] },
  });
  assert.ok(begun.structuredContent.token);
  const canceled = await client.callTool({
    name: "cancel_mod_import",
    arguments: { token: begun.structuredContent.token },
  });
  assert.equal(canceled.isError, undefined);
  const resource = await client.readResource({
    uri: entries[0]._meta.ui.resourceUri,
  });
  assert.match(resource.contents[0].text, /<title>Modframe<\/title>/);
  assert.doesNotMatch(resource.contents[0].text, /Rail Pins/);
});
