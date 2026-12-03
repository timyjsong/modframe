import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

async function withServer(cli, codexHome, operation) {
  const child = spawn(cli, ["app-server"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
    env: { ...process.env, CODEX_HOME: codexHome },
  });
  const pending = new Map();
  const exited = new Promise((resolve) => child.once("close", resolve));
  let sequence = 0;
  const fail = (error) => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    pending.clear();
  };
  child.on("error", fail);
  child.once("close", () => fail(Error("The fixture backend exited.")));
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(Error(message.error.message));
    else entry.resolve(message.result);
  });
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error(`Fixture request timed out: ${method}`));
      }, 20000);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
      );
    });
  try {
    await call("initialize", {
      clientInfo: { name: "mod-manager-test", version: "1" },
      capabilities: { experimentalApi: true },
    });
    child.stdin.write('{"jsonrpc":"2.0","method":"initialized"}\n');
    return await operation(call);
  } finally {
    child.stdin.end();
    await Promise.race([exited, delay(4000)]);
    if (child.exitCode === null) child.kill();
    await exited;
    lines.close();
  }
}

// Creates local synthetic data; never starts a model turn or sends a message.
export async function createChatFixture(cli, codexHome, cwd) {
  let id;
  const owned = [];
  const remove = () =>
    owned.length &&
    withServer(cli, codexHome, async (call) => {
      for (const threadId of owned) await call("thread/archive", { threadId });
    });
  try {
    await withServer(cli, codexHome, async (call) => {
      id = (
        await call("thread/start", {
          cwd,
          modelProvider: "openai",
          ephemeral: false,
          sandbox: "read-only",
          approvalPolicy: "never",
        })
      ).thread.id;
      owned.push(id);
      await call("thread/inject_items", {
        threadId: id,
        items: [
          {
            type: "message",
            role: "user",
            content: [
              {
                type: "input_text",
                text: "Synthetic session navigation check.",
              },
            ],
          },
          {
            type: "message",
            role: "assistant",
            content: [
              {
                type: "output_text",
                text: "Synthetic session navigation check.",
              },
            ],
          },
        ],
      });
      await call("thread/name/set", {
        threadId: id,
        name: "Rail Pins panel example",
      });
      // A fork materializes the synthetic history without executing a turn.
      id = (
        await call("thread/fork", {
          threadId: id,
          cwd,
          modelProvider: "openai",
          ephemeral: false,
          sandbox: "read-only",
          approvalPolicy: "never",
        })
      ).thread.id;
      owned.push(id);
      await call("thread/name/set", {
        threadId: id,
        name: "Rail Pins panel example",
      });
      const read = (
        await call("thread/read", { threadId: id, includeTurns: false })
      ).thread;
      assert.equal(read.id, id);
      console.log(
        JSON.stringify({
          fixture: true,
          ephemeral: read.ephemeral,
          hasPath: !!read.path,
          titleMatches: read.name === "Rail Pins panel example",
        }),
      );
      let visible = false;
      for (let attempt = 0; attempt < 15; attempt++) {
        const listed = await call("thread/list", {
          modelProviders: [],
          limit: 100,
        });
        if (listed.data.some((thread) => thread.id === id)) {
          visible = true;
          break;
        }
        await delay(200);
      }
      assert.ok(
        visible,
        `The synthetic fixture must appear in the native thread list (source ${JSON.stringify(read.source)}).`,
      );
    });
    return { id, remove };
  } catch (error) {
    await remove();
    throw error;
  }
}
