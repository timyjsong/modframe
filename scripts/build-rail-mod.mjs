import { build } from "esbuild";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, "mods/rail-pins/platform");
const output = path.join(root, "dist/mods/rail-pins");
// This directory is copied into the manager archive; never retain stale files.
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await writeFile(
  path.join(output, "LICENSE"),
  (await readFile(path.join(root, "LICENSE"), "utf8")).replace(/\r\n/g, "\n"),
);
for (const file of ["mod.json", "index.mjs"])
  // Package identity must not depend on a contributor's Git line-ending setting.
  await writeFile(
    path.join(output, file),
    (await readFile(path.join(source, file), "utf8")).replace(/\r\n/g, "\n"),
  );
const result = await build({
  absWorkingDir: root,
  entryPoints: [path.join(source, "renderer.js")],
  outfile: path.join(output, "renderer.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "ModManagerRenderer",
  target: "es2022",
  metafile: true,
});
export const metafile = result.metafile;
console.log("Built the Rail Pins mod package.");
