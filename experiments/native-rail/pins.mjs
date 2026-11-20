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
export const threadLink = z
  .string()
  .trim()
  .transform((link) => link.replace(/^codex:\/\/threads\//i, ""))
  .pipe(threadId);

export function entryName(id) {
  // Rail preferences may sync. Keep the local thread ID out of the host's destination key.
  return "pin_" + createHash("sha256").update(id).digest("hex").slice(0, 32);
}

export function pinStore(directory) {
  function file(id) {
    return path.join(directory, threadId.parse(id) + ".json");
  }
  function read(id) {
    try {
      return {
        id,
        title: label.parse(JSON.parse(readFileSync(file(id), "utf8")).title),
      };
    } catch (error) {
      if (error.code === "ENOENT") return undefined;
      throw error;
    }
  }
  return {
    read,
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
            threadId.safeParse(name.slice(0, -5)).success,
        )
        .map((name) => read(name.slice(0, -5)))
        .filter(Boolean);
    },
    save(id, title) {
      const target = file(id);
      const contents = JSON.stringify({ title: label.parse(title) });
      mkdirSync(directory, { recursive: true });
      const temp = path.join(directory, randomUUID() + ".tmp");
      try {
        writeFileSync(temp, contents, { flag: "wx", mode: 0o600 });
        renameSync(temp, target);
      } finally {
        rmSync(temp, { force: true });
      }
    },
    remove(id) {
      rmSync(file(id), { force: true });
    },
  };
}
