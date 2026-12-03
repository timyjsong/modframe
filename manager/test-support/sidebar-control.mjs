import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";

// Only the native harness calls this, after validating its development profile.
export async function installSidebarControl(cli, codexHome, temporaryRoot) {
  const marketplace = "mod-manager-sidebar-test";
  const pluginId = "sidebar-control@" + marketplace;
  const run = promisify(execFile);
  const command = async (...args) => {
    const { stdout } = await run(cli, args, {
      windowsHide: true,
      env: { ...process.env, CODEX_HOME: codexHome },
    });
    return JSON.parse(stdout);
  };
  const inventory = await command("plugin", "list", "--json");
  const sources = await command("plugin", "marketplace", "list", "--json");
  assert.ok(
    !inventory.installed.some((item) => item.pluginId === pluginId),
    "A sidebar control plugin already exists; it was not changed.",
  );
  assert.ok(
    !sources.marketplaces.some((item) => item.name === marketplace),
    "A sidebar test marketplace already exists; it was not changed.",
  );
  await mkdir(temporaryRoot, { recursive: true });
  const source = await mkdtemp(path.join(temporaryRoot, "sidebar-control-"));
  const plugin = path.join(source, "plugins/sidebar-control");
  const json = (file, value) =>
    writeFile(file, JSON.stringify(value, null, 2) + "\n");
  let registered = false;
  async function cleanup() {
    if (registered) {
      const current = await command("plugin", "list", "--json");
      if (current.installed.some((item) => item.pluginId === pluginId))
        await command("plugin", "remove", pluginId, "--json");
      const activeSources = await command(
        "plugin",
        "marketplace",
        "list",
        "--json",
      );
      if (activeSources.marketplaces.some((item) => item.name === marketplace))
        await command("plugin", "marketplace", "remove", marketplace, "--json");
      const after = await command("plugin", "list", "--json");
      assert.ok(!after.installed.some((item) => item.pluginId === pluginId));
      const remaining = await command(
        "plugin",
        "marketplace",
        "list",
        "--json",
      );
      assert.ok(
        !remaining.marketplaces.some((item) => item.name === marketplace),
      );
      const cache = path.join(codexHome, "plugins/cache", marketplace);
      assert.equal(path.dirname(cache), path.join(codexHome, "plugins/cache"));
      await rm(cache, { recursive: true, force: true, maxRetries: 5 });
    }
    assert.equal(path.dirname(source), path.resolve(temporaryRoot));
    await rm(source, { recursive: true, force: true, maxRetries: 5 });
  }
  try {
    await mkdir(path.join(source, ".agents/plugins"), { recursive: true });
    await mkdir(path.join(plugin, "runtime"), { recursive: true });
    await copyFile(process.execPath, path.join(plugin, "runtime/node.exe"));
    await build({
      entryPoints: [
        fileURLToPath(new URL("./sidebar-control/server.mjs", import.meta.url)),
      ],
      bundle: true,
      platform: "node",
      target: "node22",
      format: "cjs",
      outfile: path.join(plugin, "server.cjs"),
    });
    await build({
      entryPoints: [
        fileURLToPath(new URL("./sidebar-control/view.mjs", import.meta.url)),
      ],
      bundle: true,
      platform: "browser",
      target: "es2022",
      outfile: path.join(plugin, "view.js"),
    });
    await json(path.join(plugin, "plugin.json"), {
      $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
      name: "sidebar-control",
      version: "0.0.1",
      description: "Temporary sidebar reproduction fixture.",
    });
    await json(path.join(plugin, "mcp.json"), {
      $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
      mcpServers: {
        "sidebar-control": {
          type: "stdio",
          command: "./runtime/node.exe",
          args: ["./server.cjs"],
          cwd: "${PLUGIN_ROOT}",
        },
      },
    });
    await json(path.join(source, ".agents/plugins/marketplace.json"), {
      name: marketplace,
      plugins: [
        {
          name: "sidebar-control",
          source: { source: "local", path: "./plugins/sidebar-control" },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
        },
      ],
    });
    registered = true;
    await command("plugin", "marketplace", "add", source, "--json");
    await command("plugin", "add", pluginId, "--json");
    return cleanup;
  } catch (error) {
    try {
      await cleanup();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Sidebar fixture setup and cleanup failed.",
      );
    }
    throw error;
  }
}
