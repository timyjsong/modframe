import path from "node:path";
import { remoteHost, threadId } from "./pins.mjs";

// Read the profile's existing sidebar index. Keep the private schema boundary here.
async function queryCatalog(home, sql, ...bindings) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(home, "sqlite", "codex.db"), {
    readOnly: true,
  });
  try {
    db.exec("PRAGMA busy_timeout=200");
    return db.prepare(sql).all(...bindings);
  } finally {
    db.close();
  }
}
const rows = `
  SELECT c.thread_id AS id, c.host_id AS hostId, h.host_kind AS kind,
         c.display_title AS title, coalesce(c.source_updated_at, 0) AS updated
    FROM local_thread_catalog c JOIN local_thread_catalog_hosts h USING (host_id)
   WHERE c.missing_candidate = 0 AND c.source_kind IN ('cli', 'vscode', 'appServer')`;

function chat(row) {
  return {
    id: threadId.parse(row.id),
    hostId: remoteHost.parse(row.hostId),
    title: (row.title?.trim() || "Untitled chat")
      .replace(/\s+/g, " ")
      .slice(0, 100)
      .trim(),
  };
}
export async function readRemoteChat(home, id, hostId) {
  const [row] = await queryCatalog(
    home,
    rows + " AND h.host_kind = 'ssh' AND c.thread_id = ? AND c.host_id = ?",
    id,
    hostId,
  );
  if (!row) throw Error("This SSH chat is unavailable in the desktop catalog.");
  return chat(row);
}
// Thread entrypoints currently identify the chat without identifying its host.
// Ambiguous IDs belong in the picker, where the user chooses the source.
export async function catalogOwners(home, id) {
  return queryCatalog(
    home,
    rows + " AND h.host_kind IN ('local', 'ssh') AND c.thread_id = ?",
    id,
  );
}
export async function listRemoteChats(home, query, cursor) {
  const pageSize = 30;
  const bindings = [query || ""];
  let after = "";
  if (cursor) {
    const key = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!Array.isArray(key) || key.length !== 3 || !Number.isFinite(key[0]))
      throw Error("Invalid page.");
    bindings.push(key[0], remoteHost.parse(key[1]), threadId.parse(key[2]));
    after =
      " AND (coalesce(c.source_updated_at, 0), c.host_id, c.thread_id) < (?, ?, ?)";
  }
  const page = await queryCatalog(
    home,
    rows +
      `
    AND h.host_kind = 'ssh' AND instr(lower(coalesce(c.display_title, 'Untitled chat')), lower(?)) > 0` +
      after +
      " ORDER BY updated DESC, c.host_id DESC, c.thread_id DESC LIMIT ?",
    ...bindings,
    pageSize + 1,
  );
  const visible = page.slice(0, pageSize);
  const last = visible.at(-1);
  return {
    chats: visible.map(chat),
    nextCursor:
      page.length > pageSize
        ? Buffer.from(
            JSON.stringify([last.updated, last.hostId, last.id]),
          ).toString("base64url")
        : null,
  };
}
