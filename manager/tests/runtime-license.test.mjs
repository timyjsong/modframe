import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

test(
  "Windows installer requires nonempty Node license text before changing installation state",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "node-license-"));
    t.after(() => {
      assert.equal(path.dirname(root), path.resolve(tmpdir()));
      return rm(root, { recursive: true, force: true });
    });
    const inspect = () =>
      promisify(execFile)(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          ". $env:MOD_TEST_COMMON; Get-NodeLicensePath (Join-Path $env:MOD_TEST_ROOT 'node.exe')",
        ],
        {
          windowsHide: true,
          env: {
            ...process.env,
            MOD_TEST_ROOT: root,
            MOD_TEST_COMMON: fileURLToPath(
              new URL("../windows/Common.ps1", import.meta.url),
            ),
          },
        },
      );
    await assert.rejects(inspect(), /missing its license text/);
    await writeFile(path.join(root, "LICENSE"), "");
    await assert.rejects(inspect(), /missing its license text/);
    const license = path.join(root, "LICENSE.txt");
    await writeFile(license, "Synthetic runtime license text.");
    assert.equal((await inspect()).stdout.trim(), license);
  },
);
