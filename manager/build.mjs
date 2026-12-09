import { build as esbuild } from "esbuild";
import { mkdir, readFile, writeFile, copyFile, rm, cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { writeDependencyNotices } from "../scripts/dependency-notices.mjs";
import { bundleNodeRuntime } from "../scripts/node-runtime.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const metafiles = [];
async function build(options) {
  const result = await esbuild({ ...options, metafile: true });
  metafiles.push(result.metafile);
  return result;
}
const destination = path.join(root, "dist/mod-manager");
const plugin = path.join(destination, "plugins/mod-manager");
const native = path.join(plugin, "native");
// Recreate the generated package so stale captures, installed runtime files or
// an earlier native payload cannot silently enter the next release archive.
await rm(destination, { recursive: true, force: true });
if (
  process.argv.includes("--native") ||
  process.argv.includes("--native-dev")
) {
  const recipe = await readFile(
    path.join(root, "manager/native/qualified-build.json"),
    "utf8",
  );
  if (
    recipe !==
    (await readFile(
      path.join(root, "work/native-attach/qualified-build.json"),
      "utf8",
    ))
  )
    throw Error(
      "Rebuild the native adapter for the current qualified-build.json before packaging.",
    );
  await mkdir(native, { recursive: true });
  for (const file of ["adapter.dll", "attach.exe", "hidden-start.exe"])
    await copyFile(
      path.join(root, "work/native-attach", file),
      path.join(native, file),
    );
  await writeFile(
    path.join(native, "qualified-build.json"),
    recipe.replace(/\r\n/g, "\n"),
  );
  await writeFile(
    path.join(native, "THIRD-PARTY-NOTICES.txt"),
    (
      await readFile(
        path.join(root, "manager/native/THIRD-PARTY-NOTICES.txt"),
        "utf8",
      )
    ).replace(/\r\n/g, "\n"),
  );
  await copyFile(
    path.join(root, "licenses/MSVC-STL-LICENSE.txt"),
    path.join(native, "MSVC-STL-LICENSE.txt"),
  );
  await build({
    absWorkingDir: root,
    entryPoints: ["manager/native/bootstrap.mjs"],
    outfile: path.join(native, "bootstrap.cjs"),
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    external: ["electron"],
  });
  await build({
    absWorkingDir: root,
    entryPoints: ["manager/native/event-start.mjs"],
    outfile: path.join(plugin, "dist/event-start.cjs"),
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
  });
  const rail = await import("../scripts/build-rail-mod.mjs");
  // Rail Pins currently has no npm runtime dependency. Its future imports still
  // need to be represented in the distribution notices.
  metafiles.push(rail.metafile);
  await cp(
    path.join(root, "dist/mods/rail-pins"),
    path.join(plugin, "library/rail-pins"),
    { recursive: true },
  );
}
await mkdir(path.join(destination, ".agents/plugins"), { recursive: true });
await mkdir(path.join(plugin, "dist"), { recursive: true });
await copyFile(path.join(root, "LICENSE"), path.join(plugin, "LICENSE"));
if (
  process.argv.some((flag) =>
    ["--native", "--native-dev", "--runtime"].includes(flag),
  )
)
  await bundleNodeRuntime(root, plugin);
const metadata = JSON.parse(
  await readFile(new URL("./plugin.json", import.meta.url), "utf8"),
);
await Promise.all([
  ...["install-entry", "stop-entry"].map((name) =>
    build({
      absWorkingDir: root,
      entryPoints: [`manager/${name}.mjs`],
      bundle: true,
      outfile: path.join(plugin, `dist/${name}.cjs`),
      platform: "node",
      target: "node22",
      format: "cjs",
    }),
  ),
  build({
    absWorkingDir: root,
    entryPoints: ["manager/service.mjs"],
    bundle: true,
    outfile: path.join(plugin, "dist/service.cjs"),
    platform: "node",
    target: "node22",
    format: "cjs",
  }),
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
    plugins: [
      {
        name: "normalize-html-line-endings",
        setup(builder) {
          builder.onLoad({ filter: /\.html$/ }, async ({ path: file }) => ({
            contents: (await readFile(file, "utf8")).replace(/\r\n/g, "\n"),
            loader: "text",
          }));
        },
      },
    ],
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
console.log(`Built Modframe ${metadata.version}.`);
await copyFile(
  path.join(root, "licenses/LUCIDE-LICENSE.txt"),
  path.join(plugin, "ICON-NOTICES.txt"),
);
const dependencies = await writeDependencyNotices(root, plugin, metafiles);
console.log(
  `Included notices for ${dependencies.length} bundled JavaScript dependencies.`,
);
