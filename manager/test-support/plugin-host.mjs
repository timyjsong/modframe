import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

// Exercise ChatGPT's plugin loader, not just the standalone MCP server. The
// loader also validates executable paths and expands PLUGIN_ROOT/PLUGIN_DATA.
export async function inspectPluginHost(cli, codexHome) {
  const child = spawn(cli, ["app-server"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
    env: { ...process.env, CODEX_HOME: codexHome },
  });
  const closed = new Promise((resolve) => child.once("close", resolve));
  const pending = new Map();
  let sequence = 0;
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  });
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, {
        resolve,
        reject,
        timer: setTimeout(
          () => reject(Error("Native plugin request timed out: " + method)),
          30000,
        ),
      });
      child.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
      );
    });
  child.on("error", (error) => {
    for (const request of pending.values()) request.reject(error);
  });
  try {
    await call("initialize", {
      clientInfo: { name: "mod-manager-verification", version: "1" },
      capabilities: { experimentalApi: true },
    });
    child.stdin.write('{"jsonrpc":"2.0","method":"initialized"}\n');
    const response = await call("mcpServerStatus/list", {
      serverName: "mod-manager",
      detail: "full",
    });
    return response.data.find(
      (server) => server.pluginId === "mod-manager@desktop-mods",
    );
  } finally {
    for (const request of pending.values()) clearTimeout(request.timer);
    lines.close();
    child.stdin.end();
    await Promise.race([closed, delay(3000)]);
    if (child.exitCode === null) child.kill();
    await closed;
  }
}
