import net from "node:net";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { MOD_OPERATION_TIMEOUT_MS } from "./timeouts.mjs";

export async function connectService(dataRoot, hostPid) {
  const descriptor = JSON.parse(
    await readFile(path.join(dataRoot, "service.json"), "utf8"),
  );
  if (
    descriptor.schema !== 1 ||
    !Number.isInteger(descriptor.pid) ||
    descriptor.pid <= 0 ||
    !/^\\\\\.\\pipe\\mod-manager-service-[a-f0-9-]+$/.test(
      descriptor.endpoint,
    ) ||
    !/^[a-f0-9]{64}$/.test(descriptor.token)
  )
    throw Error("Invalid runtime descriptor.");
  const socket = net.connect(descriptor.endpoint);
  socket.setEncoding("utf8");
  let sequence = 0,
    buffer = "",
    closed = false;
  const pending = new Map();
  const fail = (error) => {
    closed = true;
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    pending.clear();
  };
  socket.on("error", fail);
  socket.on("close", () => fail(Error("The mod runtime stopped.")));
  socket.on("data", (chunk) => {
    buffer += chunk;
    if (buffer.length > 1024 * 1024) {
      socket.destroy();
      return;
    }
    for (let end; (end = buffer.indexOf("\n")) >= 0;) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      try {
        const response = JSON.parse(line),
          entry = pending.get(response.id);
        if (!entry) continue;
        pending.delete(response.id);
        clearTimeout(entry.timer);
        if (response.error) entry.reject(Error(response.error));
        else entry.resolve(response.value);
      } catch {
        socket.destroy();
        return;
      }
    }
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.destroy();
      reject(Error("Runtime connection timed out."));
    }, 3000);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
  const request = (operation, args = []) =>
    new Promise((resolve, reject) => {
      if (closed) return reject(Error("The mod runtime stopped."));
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error("The mod runtime did not respond."));
      }, MOD_OPERATION_TIMEOUT_MS);
      pending.set(id, { resolve, reject, timer });
      socket.write(
        JSON.stringify({ id, token: descriptor.token, operation, args }) + "\n",
      );
    });
  const proxy = Object.fromEntries(
    [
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
    ].map((name) => [name, (...args) => request(name, args)]),
  );
  proxy.disconnect = () => socket.destroy();
  try {
    await proxy.snapshot();
    if (hostPid && descriptor.hostPid !== hostPid)
      throw Error("The runtime belongs to another app process.");
    return proxy;
  } catch (error) {
    proxy.disconnect();
    throw error;
  }
}
