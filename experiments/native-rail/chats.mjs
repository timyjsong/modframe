import { spawn } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";
import { threadId } from "./pins.mjs";
import { catalogOwners, readRemoteChat } from "./desktop-catalog.mjs";

// The host gives the plugin a private data directory inside the active Codex home.
// An unfamiliar layout must never fall back to the user's default profile.
export function profileForData(directory) {
  const parent = path.dirname(directory);
  const home = path.resolve(parent, "../../..");
  if (
    path.relative(home, parent) !==
    path.join("plugins", "data", "agent-plugins")
  ) {
    throw Error("Cannot identify this plugin's Codex profile.");
  }
  return home;
}

// One short-lived, metadata-only app-server request. No model turn or chat resume.
function request(home, method, params) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === "win32" ? "codex.exe" : "codex",
      ["app-server"],
      {
        env: { ...process.env, CODEX_HOME: home },
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    const lines = createInterface({ input: child.stdout });
    const send = (message) =>
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
    const timer = setTimeout(
      () => finish(Error("Chat lookup timed out.")),
      12000,
    );
    let done = false;
    function finish(error, value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      lines.close();
      child.stdin.end();
      if (error) child.kill();
      if (error) reject(error);
      else resolve(value);
    }
    const failed = () =>
      finish(Error("The local chat catalog is unavailable."));
    child.once("error", failed);
    child.stdin.on("error", failed);
    child.once("exit", failed);
    lines.on("line", (line) => {
      let response;
      try {
        response = JSON.parse(line);
      } catch {
        return;
      }
      if (response.id !== 1 && response.id !== 2) return;
      if (response.error) return failed();
      if (response.id === 1) {
        send({ method: "initialized" });
        send({ id: 2, method, params });
      } else finish(null, response.result);
    });
    send({
      id: 1,
      method: "initialize",
      params: {
        clientInfo: { name: "rail-pins", version: "1" },
        capabilities: {},
      },
    });
  });
}

function summary(thread) {
  const id = threadId.safeParse(thread?.id);
  if (
    !id.success ||
    thread.ephemeral ||
    !["cli", "vscode", "appServer"].includes(thread.source)
  )
    return null;
  const title = (
    thread.name?.trim() ||
    thread.preview?.trim() ||
    "Untitled chat"
  )
    .replace(/\s+/g, " ")
    .slice(0, 100)
    .trim();
  return { id: id.data, title };
}
export async function readChat(data, id, hostId) {
  if (hostId) return readRemoteChat(profileForData(data), id, hostId);
  const result = await request(profileForData(data), "thread/read", {
    threadId: id,
    includeTurns: false,
  });
  const chat = summary(result.thread);
  if (!chat || chat.id !== id) throw Error("This local chat is unavailable.");
  return chat;
}
export async function currentChat(data, id) {
  const owners = await catalogOwners(profileForData(data), id).catch(() => []);
  if (owners.length > 1)
    throw Error("Choose the chat and its host in Rail Pins settings.");
  return readChat(
    data,
    id,
    owners[0]?.kind === "ssh" ? owners[0].hostId : undefined,
  );
}
export async function listChats(data, query, cursor) {
  const result = await request(profileForData(data), "thread/list", {
    searchTerm: query || undefined,
    cursor,
    limit: 30,
    sortKey: "updated_at",
    archived: false,
    sourceKinds: ["cli", "vscode", "appServer"],
    modelProviders: [],
    useStateDbOnly: true,
  });
  return {
    chats: result.data.map(summary).filter(Boolean),
    nextCursor: result.nextCursor ?? null,
  };
}
