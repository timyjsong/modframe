import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  entryName,
  label,
  pinStore,
  remoteHost,
  threadId,
  threadLink,
} from "./pins.mjs";
import { z } from "zod";
import { currentChat, listChats, profileForData, readChat } from "./chats.mjs";
import { listRemoteChats } from "./desktop-catalog.mjs";
import { modPreferences } from "./mods.mjs";
import managerPage from "./manager.html";
import railPage from "./rail.html";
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
  const entry = entries.get(key);
  if (!entry || !store.read(entry.id, entry.hostId))
    return {
      isError: true,
      content: [{ type: "text", text: "This pin was removed." }],
    };
  return result({
    id: entry.id,
    ...(entry.hostId ? { hostId: entry.hostId } : {}),
  });
}
function refreshEntries() {
  const enabled = railEnabled();
  for (const [tool, active] of [
    [railLibrary, enabled],
    [chatPanel, enabled && mods.showChatAction()],
  ]) {
    if (tool.enabled !== active) active ? tool.enable() : tool.disable();
  }
  const pins = enabled ? store.list() : [];
  const saved = new Set(pins.map((item) => entryName(item.id, item.hostId)));
  for (const [key, entry] of entries) {
    if (!saved.has(key)) {
      entry.tool.remove();
      entry.resource.remove();
      entries.delete(key);
    }
  }
  for (const { id, hostId, title } of pins) {
    const key = entryName(id, hostId);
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
    entries.set(key, { id, hostId, resource, tool });
  }
  return result({ pins });
}
function listMods() {
  return result({ mods: mods.list() });
}
function updateMods(change) {
  change();
  refreshEntries();
  return listMods();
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
const pickerPage = "ui://rail-entry/rail.html";
const railLibrary = server.registerTool(
  "open_rail_pins",
  uiEntry("Rail Pins", pickerPage),
  () => (railEnabled() ? refreshEntries() : disabled()),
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
    if (!railEnabled() || !mods.showChatAction()) return disabled();
    const id = threadId.safeParse(extra._meta?.threadId);
    if (!id.success) return result({ current: null });
    try {
      const current = await currentChat(dataRoot, id.data);
      return result({
        current,
        saved: Boolean(store.read(current.id, current.hostId)),
      });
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
      source: z.enum(["local", "ssh"]).optional(),
      cursor: z.string().max(4096).optional(),
    },
  },
  async ({ query, cursor, source }) => {
    if (!railEnabled()) return disabled();
    return result(
      source === "ssh"
        ? await listRemoteChats(profileForData(dataRoot), query, cursor)
        : await listChats(dataRoot, query, cursor),
    );
  },
);
server.registerTool(
  "save_chat",
  {
    _meta: appOnly,
    annotations: { destructiveHint: false, openWorldHint: false },
    inputSchema: {
      id: threadId,
      hostId: remoteHost.optional(),
      fromCurrentChat: z.boolean().optional(),
    },
  },
  async ({ id, hostId, fromCurrentChat }, extra) => {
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
    const chat = fromCurrentChat
      ? await currentChat(dataRoot, id)
      : await readChat(dataRoot, id, hostId);
    if (chat.hostId !== hostId)
      throw Error("The open chat's host has changed.");
    if (!railEnabled()) return disabled();
    store.save(chat.id, chat.title, chat.hostId);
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
    inputSchema: { id: threadId, hostId: remoteHost.optional() },
    annotations: { openWorldHint: false },
  },
  ({ id, hostId }) => {
    if (!railEnabled()) return disabled();
    store.remove(id, hostId);
    return refreshEntries();
  },
);
for (const [name, uri, template] of [
  ["desktop-mods", home, managerPage],
  ["rail-pins", pickerPage, railPage],
  [
    "current-chat",
    currentPage,
    railPage.replace("<main data-rail>", "<main data-current>"),
  ],
]) {
  registerPage(name, uri, template);
}
refreshEntries();
server.connect(new StdioServerTransport()).catch(() => {
  console.error("Could not start Desktop Mods.");
  process.exitCode = 1;
});
