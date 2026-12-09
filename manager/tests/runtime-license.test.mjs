import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  writeFile,
  rm,
  cp,
  copyFile,
  mkdir,
  access,
} from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import runtime from "../windows/node-runtime.json" with { type: "json" };
import { verifyNodeRuntime } from "../../scripts/node-runtime.mjs";

test(
  "bundled runtime is pinned and invalid payloads are rejected before installation",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "node-runtime-"));
    const repo = fileURLToPath(new URL("../../", import.meta.url));
    const source = path.join(
      repo,
      "work/node-runtime",
      `${runtime.version}-win-x64`,
    );
    const payload = path.join(
      root,
      "dist/mod-manager/plugins/mod-manager/runtime",
    );
    await mkdir(path.dirname(payload), { recursive: true });
    await cp(source, payload, { recursive: true });
    await cp(
      path.join(repo, "manager/windows"),
      path.join(root, "manager/windows"),
      { recursive: true },
    );
    await copyFile(
      path.join(repo, "Install.ps1"),
      path.join(root, "Install.ps1"),
    );
    const home = path.join(root, "untouched-home");
    t.after(() => {
      assert.equal(path.dirname(root), path.resolve(tmpdir()));
      return rm(root, { recursive: true, force: true });
    });
    const inspect = (install = false) =>
      promisify(execFile)(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          install
            ? "& (Join-Path $env:MOD_TEST_ROOT 'Install.ps1') -CodexHome $env:MOD_TEST_HOME"
            : ". $env:MOD_TEST_COMMON; (Get-VerifiedNodeRuntime $env:MOD_TEST_PAYLOAD).version",
        ],
        {
          windowsHide: true,
          env: {
            ...process.env,
            MOD_TEST_ROOT: root,
            MOD_TEST_HOME: home,
            MOD_TEST_PAYLOAD: payload,
            MOD_TEST_COMMON: fileURLToPath(
              new URL("../windows/Common.ps1", import.meta.url),
            ),
          },
        },
      );
    assert.equal((await inspect()).stdout.trim(), runtime.version);
    await verifyNodeRuntime(payload);
    for (const [file, contents, error] of [
      ["LICENSE", "", /checksum verification/],
      [
        "node.exe",
        "Invalid executable; must never run.",
        /checksum verification/,
      ],
      [
        "runtime.json",
        JSON.stringify({ ...runtime, version: "0.0.0" }),
        /manifest differs/,
      ],
    ]) {
      await writeFile(path.join(payload, file), contents);
      await assert.rejects(inspect(true), error);
      await assert.rejects(access(home), { code: "ENOENT" });
      await assert.rejects(verifyNodeRuntime(payload));
      await copyFile(path.join(source, file), path.join(payload, file));
    }
    await rm(path.join(payload, "runtime.json"));
    await assert.rejects(inspect(true), /Bundled Node runtime is missing/);
    await assert.rejects(access(home), { code: "ENOENT" });
  },
);
