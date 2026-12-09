import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { Console } from "node:console";
import { createManager, VERSION } from "./runtime.mjs";
import { writeJson, childPath } from "./files.mjs";
import { bindInstallation, requestRemoval } from "./installation.mjs";
import template from "./ui/index.html";
import { attachNativeHost } from "./native-host.mjs";
import { hostHealth } from "./host-health.mjs";
import { iconSvg, managerIcon } from "./ui/icons.mjs";

async function main() {
  // stdout belongs exclusively to the MCP transport, including during mod activation.
  globalThis.console = new Console({
    stdout: process.stderr,
    stderr: process.stderr,
  });
  const dataRoot = process.env.MOD_MANAGER_DATA;
  if (!dataRoot || !path.isAbsolute(dataRoot))
    throw Error("The plugin data directory is unavailable.");
  const installation = bindInstallation(dataRoot);
  let manager, attachmentFailure;
  const nativeIncluded = existsSync(
    path.join(__dirname, "../native/adapter.dll"),
  );
  try {
    manager = await attachNativeHost(__dirname, dataRoot);
  } catch (error) {
    attachmentFailure = error;
    writeJson(childPath(dataRoot, "native-attach-error.json"), {
      startedAt: new Date().toISOString(),
      error: error.message,
    });
  }
  manager ??= await createManager({
    dataRoot,
    workerUrl: path.join(__dirname, "mod-worker.mjs"),
  });
  if (manager.disconnect)
    rmSync(childPath(dataRoot, "native-attach-error.json"), { force: true });
  let closing = false;
  const snapshot = async () => ({
    ...(await manager.snapshot()),
    canUninstallManager: !!installation,
  });
  writeJson(childPath(dataRoot, "mod-manager.json"), {
    version: VERSION,
    startedAt: new Date().toISOString(),
    pid: process.pid,
    installationId: installation?.id,
  });
  // The native host makes a luminance mask and supplies its own theme color.
  // Opaque black geometry keeps that mask fully visible in either theme.
  const icons = [
    {
      src:
        "data:image/svg+xml;base64," +
        Buffer.from(
          iconSvg(managerIcon, 24).replaceAll("currentColor", "#000000"),
        ).toString("base64"),
      mimeType: "image/svg+xml",
      sizes: ["any"],
    },
  ];
  const server = new McpServer({
    name: "mod-manager",
    version: VERSION,
    icons,
  });
  const uri = "ui://mod-manager/dashboard.html";
  const mimeType = "text/html;profile=mcp-app";
  const appOnly = { ui: { visibility: ["app"] } };
  const result = (data) => ({
    content: [],
    structuredContent: {
      ...data,
      canUninstallManager: !!installation,
      ...(data.mods && {
        hostHealth: hostHealth(data, {
          nativeIncluded,
          failure: attachmentFailure,
        }),
      }),
    },
  });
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
    async () => result(await snapshot()),
  );
  tool("list_mods", {}, snapshot, { readOnly: true });
  tool(
    "uninstall_manager",
    { confirmRemoval: z.literal(true) },
    async () => {
      const response = await requestRemoval(installation, manager);
      // Deliver the tool response before releasing the runtime executable so the
      // one-shot cleanup process can remove it. ChatGPT itself is never stopped.
      setTimeout(() => {
        void shutdown().finally(() => process.exit(0));
      }, 500);
      return response;
    },
    { executesMods: true },
  );
  tool("refresh_library", {}, () => manager.refresh());
  tool(
    "begin_mod_import",
    {
      files: z
        .array(
          z.object({
            path: z.string().max(240),
            size: z
              .number()
              .int()
              .min(0)
              .max(16 * 1024 * 1024),
          }),
        )
        .min(1)
        .max(256),
    },
    ({ files }) => manager.beginImport(files),
  );
  tool(
    "write_mod_import",
    {
      token: z.string().uuid(),
      path: z.string().max(240),
      offset: z.number().int().min(0),
      data: z.string().max(349528),
    },
    (chunk) => manager.writeImport(chunk),
  );
  tool("finish_mod_import", { token: z.string().uuid() }, ({ token }) =>
    manager.finishImport(token),
  );
  tool("cancel_mod_import", { token: z.string().uuid() }, ({ token }) =>
    manager.cancelImport(token),
  );
  tool("rollback_mod", { id: z.string() }, ({ id }) => manager.rollback(id), {
    executesMods: true,
  });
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
  async function shutdown() {
    if (closing) return;
    closing = true;
    if (manager.disconnect) manager.disconnect();
    else await manager.close();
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
