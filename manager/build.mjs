import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const destination = path.join(root, "dist/mod-manager");
const plugin = path.join(destination, "plugins/mod-manager");
await mkdir(path.join(destination, ".agents/plugins"), { recursive: true });
await mkdir(path.join(plugin, "dist"), { recursive: true });
const metadata = JSON.parse(
  await readFile(new URL("./plugin.json", import.meta.url), "utf8"),
);
await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: ["manager/doctor-entry.mjs"],
    bundle: true,
    outfile: path.join(plugin, "dist/doctor.cjs"),
    platform: "node",
    target: "node22",
    format: "cjs",
  }),
  build({
    absWorkingDir: root,
    entryPoints: ["manager/mod-worker.mjs"],
    bundle: true,
    outfile: path.join(plugin, "dist/mod-worker.mjs"),
    platform: "node",
    target: "node22",
    format: "esm",
    supported: { "dynamic-import": true },
  }),
  build({
    absWorkingDir: root,
    entryPoints: ["manager/ui/view.mjs"],
    bundle: true,
    minify: true,
    outfile: path.join(plugin, "dist/view.js"),
    platform: "browser",
    target: "es2022",
  }),
  build({
    absWorkingDir: root,
    stdin: { contents: "import './manager/server.mjs'", resolveDir: root },
    bundle: true,
    outfile: path.join(plugin, "dist/server.cjs"),
    platform: "node",
    target: "node22",
    format: "cjs",
    loader: { ".html": "text" },
    supported: { "dynamic-import": true },
  }),
]);
await writeFile(
  path.join(plugin, "plugin.json"),
  JSON.stringify(metadata, null, 2) + "\n",
);
await writeFile(
  path.join(plugin, "mcp.json"),
  JSON.stringify(
    {
      $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
      mcpServers: {
        "mod-manager": {
          type: "stdio",
          command: "node",
          args: ["./dist/server.cjs"],
          cwd: "${PLUGIN_ROOT}",
          env: { MOD_MANAGER_DATA: "${PLUGIN_DATA}" },
        },
      },
    },
    null,
    2,
  ) + "\n",
);
await writeFile(
  path.join(destination, ".agents/plugins/marketplace.json"),
  JSON.stringify(
    {
      name: "desktop-mods",
      plugins: [
        {
          name: "mod-manager",
          source: { source: "local", path: "./plugins/mod-manager" },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
          category: "Productivity",
        },
      ],
    },
    null,
    2,
  ) + "\n",
);
console.log(`Built Mod Manager ${metadata.version}.`);
