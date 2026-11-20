import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { entryName, label, pinStore, threadId, threadLink } from "./pins.mjs";
import { z } from "zod";
import { listChats, readChat } from "./chats.mjs";
import { modPreferences } from "./mods.mjs";
import managerPage from "./manager.html";
import pinPage from "./pin.html";
import { version } from "./plugins/rail-entry/plugin.json";

const server = new McpServer({ name: "rail-entry", version });
const dataRoot = process.env.DESKTOP_MODS_DATA;
if (!dataRoot || !path.isAbsolute(dataRoot))
  throw new Error("The plugin data directory is unavailable.");
const store = pinStore(path.join(dataRoot, "pins"));
const mods = modPreferences(dataRoot);
const railEnabled = () => mods.enabled("rail-pins");
const disabled = () => ({
  isError: true,
  content: [{ type: "text", text: "Rail Pins is disabled." }],
});
const entries = new Map();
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
function resolveDestination(key) {
  if (!railEnabled()) return disabled();
  const id = entries.get(key)?.id;
  if (!id || !store.read(id))
    return {
      isError: true,
      content: [{ type: "text", text: "This pin was removed." }],
    };
  return result({ id });
}
function refreshEntries() {
  const enabled = railEnabled();
  if (chatPanel.enabled !== enabled) {
    if (enabled) chatPanel.enable();
    else chatPanel.disable();
  }
  const pins = enabled ? store.list() : [];
  const saved = new Set(pins.map((item) => item.id));
  for (const [key, entry] of entries) {
    if (!saved.has(entry.id)) {
      entry.tool.remove();
      entry.resource.remove();
      entries.delete(key);
    }
  }
  for (const { id, title } of pins) {
    const key = entryName(id);
    const entry = entries.get(key);
    if (entry) {
      if (entry.tool.title !== title) entry.tool.update({ title });
      continue;
    }
    const uri = `ui://rail-entry/pins/${key}.html`;
    const resource = registerPage(
      key,
      uri,
      pinPage.replace("data-pin", `data-pin="${key}"`),
    );
    const tool = server.registerTool(key, uiEntry(title, uri), () =>
      resolveDestination(key),
    );
    entries.set(key, { id, resource, tool });
  }
  return result({ pins });
}
function listMods() {
  return result({ mods: mods.list() });
}
server.registerTool("open_mods", uiEntry("Desktop Mods", home), listMods);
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
  ({ id, enabled }) => {
    mods.setEnabled(id, enabled);
    refreshEntries();
    return listMods();
  },
);
const currentPage = "ui://rail-entry/current.html";
const readOnly = { readOnlyHint: true, openWorldHint: false };
const chatPanel = server.registerTool(
  "open_chat_pin",
  {
    ...uiEntry("Rail Pins", currentPage, "thread"),
    inputSchema: {},
  },
  async (_args, extra) => {
    if (!railEnabled()) return disabled();
    const id = threadId.safeParse(extra._meta?.threadId);
    if (!id.success) return result({ current: null });
    try {
      const current = await readChat(dataRoot, id.data);
      return result({ current, saved: Boolean(store.read(current.id)) });
    } catch {
      return result({ current: null });
    }
  },
);
server.registerTool(
  "find_chats",
  {
    _meta: appOnly,
    annotations: readOnly,
    inputSchema: {
      query: z.string().trim().max(200).optional(),
      cursor: z.string().max(4096).optional(),
    },
  },
  async ({ query, cursor }) =>
    railEnabled()
      ? result(await listChats(dataRoot, query, cursor))
      : disabled(),
);
server.registerTool(
  "save_chat",
  {
    _meta: appOnly,
    annotations: { destructiveHint: false, openWorldHint: false },
    inputSchema: { id: threadId, fromCurrentChat: z.boolean().optional() },
  },
  async ({ id, fromCurrentChat }, extra) => {
    if (!railEnabled()) return disabled();
    if (
      fromCurrentChat &&
      threadId.safeParse(extra._meta?.threadId).data !== id
    ) {
      return {
        isError: true,
        content: [{ type: "text", text: "The open chat has changed." }],
      };
    }
    const chat = await readChat(dataRoot, id);
    if (!railEnabled()) return disabled();
    store.save(chat.id, chat.title);
    return refreshEntries();
  },
);
server.registerTool(
  "resolve_pin",
  {
    _meta: appOnly,
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: { key: z.string().regex(/^pin_[0-9a-f]{32}$/) },
  },
  ({ key }) => resolveDestination(key),
);
server.registerTool(
  "list_pins",
  { _meta: appOnly, annotations: { readOnlyHint: true, openWorldHint: false } },
  refreshEntries,
);
server.registerTool(
  "save_pin",
  {
    _meta: appOnly,
    inputSchema: { link: threadLink, title: label },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
  ({ link, title }) => {
    if (!railEnabled()) return disabled();
    store.save(link, title);
    return refreshEntries();
  },
);
server.registerTool(
  "remove_pin",
  {
    _meta: appOnly,
    inputSchema: { id: threadId },
    annotations: { openWorldHint: false },
  },
  ({ id }) => {
    if (!railEnabled()) return disabled();
    store.remove(id);
    return refreshEntries();
  },
);
for (const [name, uri, template] of [
  ["desktop-mods", home, managerPage],
  [
    "current-chat",
    currentPage,
    managerPage.replace("<main>", "<main data-current>"),
  ],
]) {
  registerPage(name, uri, template);
}
refreshEntries();
server.connect(new StdioServerTransport()).catch(() => {
  console.error("Could not start Desktop Mods.");
  process.exitCode = 1;
});
