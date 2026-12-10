import { randomUUID } from "node:crypto";
import {
  PACKAGE_MAX_BYTES,
  PACKAGE_MAX_FILES,
  packagePath,
  packageFiles,
  packageFromFiles,
} from "./files.mjs";

export const IMPORT_CHUNK_BYTES = 256 * 1024;
export const IMPORT_CHUNK_TEXT = 4 * Math.ceil(IMPORT_CHUNK_BYTES / 3);
const IDLE_LIMIT_MS = 5 * 60 * 1000;

// One bounded transfer per profile. Importing is inert: installation is a
// separate user action. No file paths outside the selected package are accepted.
export function packageTransfer({ now = Date.now } = {}) {
  let pending;
  function current(token) {
    if (pending && now() - pending.touched > IDLE_LIMIT_MS) pending = undefined;
    if (!pending || pending.token !== token)
      throw Error("Import expired. Choose the mod folder again.");
    pending.touched = now();
    return pending;
  }
  return {
    begin(files) {
      if (pending && now() - pending.touched <= IDLE_LIMIT_MS)
        throw Error("Another mod import is in progress.");
      if (
        !Array.isArray(files) ||
        !files.length ||
        files.length > PACKAGE_MAX_FILES
      )
        throw Error("A mod folder must contain between 1 and 256 files.");
      const entries = new Map(),
        names = new Set();
      let total = 0;
      for (const file of files) {
        packagePath(file.path);
        if (
          !Number.isSafeInteger(file.size) ||
          file.size < 0 ||
          (total += file.size) > PACKAGE_MAX_BYTES
        )
          throw Error("Mod packages must be at most 16 MiB.");
        const name = file.path.toLowerCase();
        if (names.has(name)) throw Error("Duplicate mod package path.");
        names.add(name);
        entries.set(file.path, { size: file.size, offset: 0, chunks: [] });
      }
      packageFiles(
        new Map([...entries.keys()].map((name) => [name, Buffer.alloc(0)])),
      );
      pending = { token: randomUUID(), touched: now(), entries };
      return { token: pending.token, chunkBytes: IMPORT_CHUNK_BYTES };
    },
    write({ token, path, offset, data }) {
      const transfer = current(token),
        file = transfer.entries.get(path);
      if (
        !file ||
        file.offset !== offset ||
        typeof data !== "string" ||
        !data.length ||
        data.length > IMPORT_CHUNK_TEXT ||
        data.length % 4 ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(data)
      )
        throw Error("Invalid import chunk.");
      const bytes = Buffer.from(data, "base64");
      if (
        bytes.length > IMPORT_CHUNK_BYTES ||
        file.offset + bytes.length > file.size ||
        bytes.toString("base64") !== data
      )
        throw Error("Invalid import chunk size or encoding.");
      file.chunks.push(bytes);
      file.offset += bytes.length;
      return { offset: file.offset };
    },
    finish(token) {
      const transfer = current(token);
      try {
        const files = new Map();
        for (const [name, file] of transfer.entries) {
          if (file.offset !== file.size)
            throw Error("The mod folder was not fully transferred.");
          files.set(name, Buffer.concat(file.chunks));
        }
        return packageFromFiles(files);
      } finally {
        pending = undefined;
      }
    },
    cancel(token) {
      if (pending?.token === token) pending = undefined;
      return {};
    },
    clear() {
      pending = undefined;
    },
  };
}
