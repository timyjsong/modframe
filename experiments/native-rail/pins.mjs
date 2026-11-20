import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { z } from "zod";

export const threadId = z
  .string()
  .regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
  .transform((id) => id.toLowerCase());
export const label = z.string().trim().min(1).max(100);
export const remoteHost = z
  .string()
  .min(1)
  .max(512)
  .refine(
    (value) =>
      value !== "local" && value === value.trim() && !/\p{Cc}/u.test(value),
  );
export const threadLink = z
  .string()
  .trim()
  .transform((link) => link.replace(/^codex:\/\/threads\//i, ""))
  .pipe(threadId);

export function entryName(id, hostId) {
  // Keep existing local keys stable and private host addresses out of synced rail preferences.
  const identity = hostId ? JSON.stringify([hostId, id]) : id;
  return (
    "pin_" + createHash("sha256").update(identity).digest("hex").slice(0, 32)
  );
}

export function pinStore(directory) {
  function filename(id, hostId) {
    const uuid = threadId.parse(id);
    return (
      (hostId === undefined
        ? uuid
        : entryName(uuid, remoteHost.parse(hostId))) + ".json"
    );
  }
  function readFile(name) {
    try {
      const saved = JSON.parse(
        readFileSync(path.join(directory, name), "utf8"),
      );
      const title = label.parse(saved.title);
      if (!name.startsWith("pin_")) return { id: name.slice(0, -5), title };
      const id = threadId.parse(saved.id),
        hostId = remoteHost.parse(saved.hostId);
      if (filename(id, hostId) !== name)
        throw Error("Pin identity does not match its file.");
      return { id, hostId, title };
    } catch (error) {
      if (error.code === "ENOENT") return undefined;
      throw error;
    }
  }
  return {
    read(id, hostId) {
      return readFile(filename(id, hostId));
    },
    list() {
      let names;
      try {
        names = readdirSync(directory);
      } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
      }
      return names
        .filter(
          (name) =>
            name.endsWith(".json") &&
            (threadId.safeParse(name.slice(0, -5)).success ||
              /^pin_[0-9a-f]{32}\.json$/.test(name)),
        )
        .map(readFile)
        .filter(Boolean);
    },
    save(id, title, hostId) {
      const target = path.join(directory, filename(id, hostId));
      const contents = JSON.stringify({
        ...(hostId ? { id, hostId } : {}),
        title: label.parse(title),
      });
      mkdirSync(directory, { recursive: true });
      const temp = path.join(directory, randomUUID() + ".tmp");
      try {
        writeFileSync(temp, contents, { flag: "wx", mode: 0o600 });
        renameSync(temp, target);
      } finally {
        rmSync(temp, { force: true });
      }
    },
    remove(id, hostId) {
      rmSync(path.join(directory, filename(id, hostId)), { force: true });
    },
  };
}
