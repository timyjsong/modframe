import { build } from "esbuild";
import { mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, "mods/rail-pins/platform");
const output = path.join(root, "dist/mods/rail-pins");
await mkdir(output, { recursive: true });
for (const file of ["mod.json", "index.mjs"])
  await copyFile(path.join(source, file), path.join(output, file));
await build({
  absWorkingDir: root,
  entryPoints: [path.join(source, "renderer.js")],
  outfile: path.join(output, "renderer.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "ModManagerRenderer",
  target: "es2022",
});
console.log("Built the Rail Pins mod package.");
