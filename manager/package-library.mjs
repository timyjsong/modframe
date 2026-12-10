import { existsSync, renameSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { childPath, readPackage, publishPackage } from "./files.mjs";

export function importPackage(source, dataRoot) {
  return importPreparedPackage(readPackage(path.resolve(source)), dataRoot);
}

export function importPreparedPackage(pkg, dataRoot) {
  if (!path.isAbsolute(dataRoot))
    throw Error("An absolute profile data directory is required.");
  const library = childPath(dataRoot, "library");
  const incoming = publishPackage(library, "import-" + randomUUID(), pkg);
  const target = childPath(library, pkg.manifest.id);
  const previous = childPath(dataRoot, "previous-library-" + randomUUID());
  const replacing = existsSync(target);
  try {
    if (replacing) renameSync(target, previous);
    try {
      renameSync(incoming, target);
    } catch (error) {
      if (replacing) renameSync(previous, target);
      throw error;
    }
  } finally {
    rmSync(incoming, { recursive: true, force: true });
  }
  if (replacing) rmSync(previous, { recursive: true, force: true });
  return { id: pkg.manifest.id, version: pkg.manifest.version };
}
