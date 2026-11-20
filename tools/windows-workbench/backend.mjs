import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

// Drive the vendor's local backend through its stdio protocol. Inspect only our own tool and resource.
export async function verifyView(cli, options, view) {
  const child = spawn(cli, ["app-server"], {
    ...options,
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let seq = 0;
  const failed = () => {
    for (const waiter of pending.values())
      waiter.reject(Error("backend-unavailable"));
  };
  child.on("error", failed);
  child.stdin.on("error", failed);
  child.once("exit", failed);
  lines.on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const waiter = pending.get(message.id);
    if (!waiter) return;
    if (message.error) waiter.reject(Error("backend-request-failed"));
    else waiter.resolve(message.result);
  });
  async function call(method, params) {
    const id = ++seq;
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error("backend-timeout")), 30000);
        pending.set(id, { resolve, reject });
        child.stdin.write(
          JSON.stringify({ id, method, params, jsonrpc: "2.0" }) + "\n",
        );
      });
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }
  try {
    await call("initialize", {
      clientInfo: { name: "windows-workbench", version: "1" },
      capabilities: { experimentalApi: true },
    });
    child.stdin.write('{"jsonrpc":"2.0","method":"initialized"}\n');
    const { data } = await call("mcpServerStatus/list", {
      serverName: "rail-entry",
      detail: "full",
    });
    const app = data.find(
      (item) => item.pluginId === "rail-entry@desktop-mods-experiments",
    );
    const tool = Object.values(app?.tools ?? {}).find(
      (item) => item.name === "open_mods",
    );
    if (
      !tool?._meta?.["openai/ui"]?.entrypoints?.some(
        (entry) => entry.type === "global",
      )
    )
      return false;
    const uri = "ui://rail-entry/home.html";
    if (tool._meta.ui?.resourceUri !== uri) return false;
    const response = await call("mcpServer/resource/read", {
      server: app.name,
      uri,
    });
    const resource = (response.result ?? response).contents.find(
      (item) => item.uri === uri,
    );
    const script = resource?.text?.match(/<script>([\s\S]*)<\/script>/)?.[1];
    return (
      script === view.toString("utf8").replace(/<\/script/gi, "<\\/script")
    );
  } finally {
    lines.close();
    if (child.exitCode === null && child.pid) {
      const closed = once(child, "close").catch(() => {});
      child.stdin.end();
      await Promise.race([closed, delay(1200, undefined, { ref: false })]);
      if (child.exitCode === null) child.kill();
    }
  }
}
