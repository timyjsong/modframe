import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync } from "node:fs";
import path from "node:path";

const server = new McpServer({ name: "rail-entry", version: "0.1.0" });
const uri = "ui://rail-entry/home.html";
const mimeType = "text/html;profile=mcp-app";
// Workbench replaces only the browser resource between builds. Read it on each request.
const viewPath =
  process.env.DESKTOP_MODS_WORKBENCH_VIEW || path.join(__dirname, "view.js");
function page() {
  const view = readFileSync(viewPath, "utf8").replace(
    /<\/script/gi,
    "<\\/script",
  );
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Desktop Mods</title>
<main><h1>Desktop Mods</h1><p>Opening the plugin…</p></main><script>${view}</script></html>`;
}

server.registerTool(
  "open_mods",
  {
    title: "Desktop Mods",
    description: "Open the desktop mod framework test page.",
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      ui: { resourceUri: uri, visibility: ["app"] },
      "openai/ui": { entrypoints: [{ type: "global" }] },
    },
  },
  () => ({ content: [{ type: "text", text: "Desktop Mods" }] }),
);

server.registerResource("desktop-mods", uri, { mimeType }, () => ({
  contents: [{ uri, mimeType, text: page() }],
}));

server.connect(new StdioServerTransport()).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
