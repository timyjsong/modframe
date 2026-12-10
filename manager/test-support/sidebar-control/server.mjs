import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync } from "node:fs";
import path from "node:path";

// No manager runtime, mods, storage, layout styles or host navigation code.
const server = new McpServer({ name: "sidebar-control", version: "0.0.1" });
const uri = "ui://sidebar-control/page.html";
const mimeType = "text/html;profile=mcp-app";
server.registerTool(
  "open_control",
  {
    title: "Sidebar control",
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      ui: { resourceUri: uri, visibility: ["app"] },
      "openai/ui": { entrypoints: [{ type: "global" }] },
    },
  },
  () => ({ content: [] }),
);
server.registerResource("control", uri, { mimeType }, () => ({
  contents: [
    {
      uri,
      mimeType,
      text: `<!doctype html><html><head><title>Sidebar control</title></head>
      <body><h1>Sidebar control</h1><p>Minimal global plugin page.</p>
      <script>${readFileSync(path.join(__dirname, "view.js"), "utf8").replace(/<\/script/gi, "<\\/script")}</script></body></html>`,
    },
  ],
}));
server.connect(new StdioServerTransport()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
