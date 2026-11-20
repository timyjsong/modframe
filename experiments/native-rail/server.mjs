import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { modPreferences } from "./mods.mjs";
import managerPage from "./manager.html";
import { version } from "./plugins/rail-entry/plugin.json";

const server = new McpServer({ name: "rail-entry", version });
const dataRoot = process.env.DESKTOP_MODS_DATA;
if (!dataRoot || !path.isAbsolute(dataRoot))
  throw new Error("The plugin data directory is unavailable.");
const mods = modPreferences(dataRoot);
mods.identify();
const home = "ui://rail-entry/home.html";
const mimeType = "text/html;profile=mcp-app";
const viewPath =
  process.env.DESKTOP_MODS_WORKBENCH_VIEW || path.join(__dirname, "view.js");
const appOnly = { ui: { visibility: ["app"] } };

function uiEntry(title, resourceUri, type = "global") {
  return {
    title,
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      ui: { resourceUri, visibility: ["app"] },
      "openai/ui": { entrypoints: [{ type }] },
    },
  };
}
function result(data) {
  return { content: [], structuredContent: data };
}
function registerPage(name, uri, template) {
  return server.registerResource(name, uri, { mimeType }, () => {
    const view = readFileSync(viewPath, "utf8").replace(
      /<\/script/gi,
      "<\\/script",
    );
    const text = template.replace(
      "<!-- view -->",
      () => `<script>${view}</script>`,
    );
    return { contents: [{ uri, mimeType, text }] };
  });
}
function listMods() {
  return result({ mods: mods.list() });
}
function updateMods(change) {
  change();
  return listMods();
}
server.registerTool("open_mods", uiEntry("Mod Manager", home), listMods);
server.registerTool(
  "list_mods",
  { _meta: appOnly, annotations: { readOnlyHint: true, openWorldHint: false } },
  listMods,
);
server.registerTool(
  "set_mod_enabled",
  {
    _meta: appOnly,
    inputSchema: { id: z.string(), enabled: z.boolean() },
    annotations: {
      openWorldHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  ({ id, enabled }) => updateMods(() => mods.setEnabled(id, enabled)),
);
server.registerTool(
  "set_mod_installed",
  {
    _meta: appOnly,
    inputSchema: { id: z.string(), installed: z.boolean() },
    annotations: {
      openWorldHint: false,
      idempotentHint: true,
      destructiveHint: false,
    },
  },
  ({ id, installed }) => updateMods(() => mods.setInstalled(id, installed)),
);
server.registerTool(
  "set_rail_chat_action",
  {
    _meta: appOnly,
    inputSchema: { show: z.boolean() },
    annotations: {
      openWorldHint: false,
      idempotentHint: true,
      destructiveHint: false,
    },
  },
  ({ show }) => updateMods(() => mods.setShowChatAction(show)),
);
registerPage("mod-manager", home, managerPage);
server.connect(new StdioServerTransport()).catch(() => {
  console.error("Could not start Mod Manager.");
  process.exitCode = 1;
});
