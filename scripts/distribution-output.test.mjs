import assert from "node:assert/strict";
import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile, access, readFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
// Run before platform tests: this exercises real builds, replacing generated
// output only. It never loads an app profile or installed mod data.
for (const [name, script, output, manifest] of [
  [
    "manager",
    "manager/build.mjs",
    "dist/mod-manager/plugins/mod-manager",
    "plugin.json",
  ],
  [
    "Rail Pins",
    "scripts/build-rail-mod.mjs",
    "dist/mods/rail-pins",
    "mod.json",
  ],
]) {
  test(`${name} build excludes files left by a previous build`, async () => {
    const directory = path.join(root, output);
    await mkdir(directory, { recursive: true });
    const stale = path.join(directory, `stale-${randomUUID()}.txt`);
    await writeFile(stale, "Synthetic stale output; must not be distributed.");
    try {
      await promisify(execFile)(process.execPath, [path.join(root, script)], {
        cwd: root,
        windowsHide: true,
        timeout: 60000,
      });
      await assert.rejects(access(stale), { code: "ENOENT" });
      assert.ok(
        JSON.parse(await readFile(path.join(directory, manifest), "utf8"))
          .version,
      );
    } finally {
      await rm(stale, { force: true });
    }
  });
}
