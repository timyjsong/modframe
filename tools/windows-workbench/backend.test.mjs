import assert from "node:assert/strict";
import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cp, mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyView } from "./backend.mjs";

test(
  "the native backend serves two successive builds from one installed plugin",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), "workbench-backend-"));
    t.after(() =>
      rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 250,
      }),
    );
    const source = fileURLToPath(
      new URL("../../experiments/native-rail/", import.meta.url),
    );
    const market = path.join(root, "marketplace");
    await mkdir(market);
    await cp(path.join(source, ".agents"), path.join(market, ".agents"), {
      recursive: true,
    });
    await cp(path.join(source, "plugins"), path.join(market, "plugins"), {
      recursive: true,
    });
    const configPath = path.join(market, "plugins/rail-entry/mcp.json");
    const config = JSON.parse(await readFile(configPath, "utf8"));
    const viewPath = path.join(root, "view.js");
    config.mcpServers["rail-entry"].env = {
      ...config.mcpServers["rail-entry"].env,
      DESKTOP_MODS_WORKBENCH_VIEW: viewPath,
    };
    await writeFile(configPath, JSON.stringify(config));
    const options = {
      env: { ...process.env, CODEX_HOME: path.join(root, "home") },
      cwd: root,
      windowsHide: true,
      timeout: 60000,
    };
    await mkdir(options.env.CODEX_HOME);
    const run = promisify(execFile);
    await run("codex.exe", ["plugin", "marketplace", "add", market], options);
    await run(
      "codex.exe",
      ["plugin", "add", "rail-entry@desktop-mods-experiments"],
      options,
    );
    const first = await readFile(
      path.join(market, "plugins/rail-entry/dist/view.js"),
    );
    const second = Buffer.from('document.title = "Second build";');
    await writeFile(viewPath, first);
    assert.equal(await verifyView("codex.exe", options, first), true);
    await writeFile(viewPath, second);
    assert.equal(await verifyView("codex.exe", options, second), true);
    assert.equal(await verifyView("codex.exe", options, first), false);
  },
);
