import net from "node:net";
import { NATIVE_UI_TIMEOUT_MS } from "./timeouts.mjs";

// One connection owns one UI lifetime. Worker termination also closes the pipe,
// allowing the host to remove UI even when mod cleanup cannot run.
export function connectNativeUi(descriptor, request, onDisconnect = () => {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(descriptor.endpoint);
    socket.setEncoding("utf8");
    let response = "",
      ready = false,
      disposed = false,
      failed = false,
      disposal;
    const timeout = setTimeout(
      () => fail(Error("Native UI activation timed out.")),
      NATIVE_UI_TIMEOUT_MS,
    );
    function dispose() {
      if (disposal) return disposal;
      disposed = true;
      clearTimeout(timeout);
      disposal = new Promise((done) => {
        if (socket.destroyed) return done();
        const deadline = setTimeout(() => socket.destroy(), 1500);
        socket.once("close", () => {
          clearTimeout(deadline);
          done();
        });
        socket.end();
      });
      return disposal;
    }
    function fail(error) {
      if (failed || disposed) return;
      failed = true;
      if (ready) onDisconnect(error);
      else reject(error);
      dispose();
    }
    socket.once("connect", () => {
      socket.write(
        JSON.stringify({ ...request, token: descriptor.token }) + "\n",
      );
    });
    socket.on("data", (chunk) => {
      if (ready) return;
      response += chunk.toString("utf8");
      if (response.length > 65536)
        return fail(Error("Invalid native UI response."));
      const end = response.indexOf("\n");
      if (end < 0) return;
      try {
        const message = JSON.parse(response.slice(0, end));
        if (!message.ok)
          throw Error(message.error || "Native UI is unavailable.");
        ready = true;
        clearTimeout(timeout);
        resolve(dispose);
      } catch (error) {
        fail(error);
      }
    });
    socket.once("error", fail);
    socket.once("close", () =>
      fail(Error("The native UI connection stopped.")),
    );
  });
}
