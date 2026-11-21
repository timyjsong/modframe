import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Console } from "node:console";
import { createManager, VERSION } from "./runtime.mjs";
import { writeJson, childPath } from "./files.mjs";
import template from "./ui/index.html";

async function main() {
  // stdout belongs exclusively to the MCP transport, including during mod activation.
  globalThis.console = new Console({
    stdout: process.stderr,
    stderr: process.stderr,
  });
  const dataRoot = process.env.MOD_MANAGER_DATA;
  if (!dataRoot || !path.isAbsolute(dataRoot))
    throw Error("The plugin data directory is unavailable.");
  const manager = await createManager({ dataRoot });
  writeJson(childPath(dataRoot, "mod-manager.json"), {
    version: VERSION,
    startedAt: new Date().toISOString(),
    pid: process.pid,
  });
  const server = new McpServer({ name: "mod-manager", version: VERSION });
  const uri = "ui://mod-manager/dashboard.html";
  const mimeType = "text/html;profile=mcp-app";
  const appOnly = { ui: { visibility: ["app"] } };
  const result = (data) => ({ content: [], structuredContent: data });
  function tool(
    name,
    inputSchema,
    operation,
    { readOnly = false, executesMods = false } = {},
  ) {
    server.registerTool(
      name,
      {
        inputSchema,
        _meta: appOnly,
        annotations: {
          readOnlyHint: readOnly,
          destructiveHint: executesMods,
          openWorldHint: executesMods,
          idempotentHint: readOnly,
        },
      },
      async (args) => {
        try {
          return result(await operation(args));
        } catch (error) {
          return {
            isError: true,
            content: [{ type: "text", text: error.message }],
          };
        }
      },
    );
  }
  server.registerTool(
    "open_mod_manager",
    {
      title: "Mod Manager",
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: {
        ui: { resourceUri: uri, visibility: ["app"] },
        "openai/ui": { entrypoints: [{ type: "global" }] },
      },
    },
    () => result(manager.snapshot()),
  );
  tool("list_mods", {}, () => manager.snapshot(), { readOnly: true });
  tool("refresh_library", {}, () => manager.refresh());
  tool("install_mod", { id: z.string() }, ({ id }) => manager.install(id), {
    executesMods: true,
  });
  tool("uninstall_mod", { id: z.string() }, ({ id }) => manager.uninstall(id), {
    executesMods: true,
  });
  tool(
    "set_mod_enabled",
    { id: z.string(), enabled: z.boolean() },
    ({ id, enabled }) => manager.setEnabled(id, enabled),
    { executesMods: true },
  );
  tool(
    "set_mod_settings",
    { id: z.string(), settings: z.record(z.string(), z.unknown()) },
    ({ id, settings }) => manager.setSettings(id, settings),
    { executesMods: true },
  );
  server.registerResource("mod-manager", uri, { mimeType }, () => {
    const script = readFileSync(
      path.join(__dirname, "view.js"),
      "utf8",
    ).replace(/<\/script/gi, "<\\/script");
    return {
      contents: [
        {
          uri,
          mimeType,
          text: template.replace(
            "<!-- view -->",
            () => `<script>${script}</script>`,
          ),
        },
      ],
    };
  });
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    await manager.close();
    await server.close();
  }
  process.stdin.once("end", () =>
    shutdown().catch(() => {
      process.exitCode = 1;
    }),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () =>
      shutdown().catch(() => {
        process.exitCode = 1;
      }),
    );
  await server.connect(new StdioServerTransport());
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
