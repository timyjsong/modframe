import fs from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import { createManager } from "./runtime.mjs";
import { connectNativeUi } from "./native-ui-client.mjs";

async function main() {
  const dataRoot = process.env.MOD_MANAGER_DATA;
  if (!dataRoot || !path.isAbsolute(dataRoot))
    throw Error("A profile is required.");
  const native = JSON.parse(process.env.MOD_MANAGER_NATIVE_HOST);
  let stopping = false,
    manager,
    server,
    releaseNative;
  const sockets = new Set();
  const record = path.join(dataRoot, "service.json");
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    server?.close();
    await manager?.close();
    for (const socket of sockets) socket.destroy();
    await releaseNative?.();
    await fs.rm(record, { force: true }).catch(() => {});
    process.exit(0);
  }
  releaseNative = await connectNativeUi(native, { role: "manager" }, () => {
    void shutdown();
  });
  manager = await createManager({
    dataRoot,
    workerUrl: path.join(__dirname, "mod-worker.mjs"),
    capabilities: { "app.ui": native },
  });
  const descriptor = {
    schema: 1,
    pid: process.pid,
    hostPid: native.pid,
    endpoint: `\\\\.\\pipe\\mod-manager-service-${randomUUID()}`,
    token: randomBytes(32).toString("hex"),
  };
  const allowed = new Set([
    "snapshot",
    "refresh",
    "install",
    "rollback",
    "beginImport",
    "writeImport",
    "finishImport",
    "cancelImport",
    "setEnabled",
    "setSettings",
    "uninstall",
    "close",
  ]);
  server = net.createServer((socket) => {
    sockets.add(socket);
    socket.setEncoding("utf8");
    socket.on("error", () => {});
    socket.once("close", () => sockets.delete(socket));
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk;
      if (buffer.length > 1024 * 1024) {
        socket.destroy();
        return;
      }
      for (let end; (end = buffer.indexOf("\n")) >= 0;) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        void (async () => {
          let request;
          try {
            request = JSON.parse(line);
            if (
              request.token !== descriptor.token ||
              !Number.isInteger(request.id) ||
              !allowed.has(request.operation) ||
              !Array.isArray(request.args)
            ) {
              socket.destroy();
              return;
            }
            const value = await manager[request.operation](...request.args);
            socket.write(
              JSON.stringify({ id: request.id, value }) + "\n",
              () => {
                if (request.operation === "close") void shutdown();
              },
            );
          } catch (error) {
            if (request?.id)
              socket.write(
                JSON.stringify({ id: request.id, error: error.message }) + "\n",
              );
            else socket.destroy();
          }
        })();
      }
    });
  });
  server.on("error", () => {
    void shutdown();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(descriptor.endpoint, resolve);
  });
  await fs.writeFile(record + ".tmp", JSON.stringify(descriptor), {
    mode: 0o600,
  });
  await fs.rename(record + ".tmp", record);
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => {
      void shutdown();
    });
}
main().catch(() => process.exit(1));
