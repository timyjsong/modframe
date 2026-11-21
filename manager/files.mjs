import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { manifest, modId } from "./manifest.mjs";

export function childPath(root, ...parts) {
  const resolved = path.resolve(root, ...parts);
  const relative = path.relative(path.resolve(root), resolved);
  if (
    !relative ||
    relative.startsWith(".." + path.sep) ||
    relative === ".." ||
    path.isAbsolute(relative)
  )
    throw Error("Path is outside the mod directory.");
  return resolved;
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

export function writeJson(file, value) {
  const text = JSON.stringify(value, null, 2);
  if (text === undefined) throw Error("Mod data must be JSON.");
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temporary, text + "\n", { flag: "wx", mode: 0o600 });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

// Discovery never executes code. Copy from these exact bytes when installing so
// a later edit in the library cannot change an already installed package.
export function readPackage(directory) {
  const files = new Map();
  let size = 0;
  function visit(folder, prefix = "") {
    if (lstatSync(folder).isSymbolicLink())
      throw Error("Mod packages cannot contain links.");
    for (const name of readdirSync(folder).sort()) {
      if (name.startsWith(".") || name === "node_modules")
        throw Error(
          "Mods must be bundled without hidden files or node_modules.",
        );
      const relative = prefix + name;
      const file = childPath(directory, relative);
      const stat = lstatSync(file);
      if (stat.isSymbolicLink())
        throw Error("Mod packages cannot contain links.");
      if (stat.isDirectory()) visit(file, relative + "/");
      else if (stat.isFile()) {
        if (files.size >= 256 || (size += stat.size) > 16 * 1024 * 1024)
          throw Error("Mod package is too large.");
        files.set(relative, readFileSync(file));
      } else throw Error("Unsupported mod package file.");
    }
  }
  visit(directory);
  if (!files.has("mod.json")) throw Error("Missing mod.json.");
  const metadata = manifest(JSON.parse(files.get("mod.json").toString("utf8")));
  if (!files.has(metadata.entry)) throw Error("The mod entry is missing.");
  const hash = createHash("sha256");
  for (const [name, bytes] of files)
    hash
      .update(name)
      .update("\0")
      .update(String(bytes.length))
      .update("\0")
      .update(bytes);
  return { manifest: metadata, digest: hash.digest("hex"), files };
}

export function publishPackage(root, name, pkg) {
  const destination = childPath(root, name);
  if (existsSync(destination)) {
    if (readPackage(destination).digest !== pkg.digest)
      throw Error("An existing package has different contents.");
    return destination;
  }
  mkdirSync(root, { recursive: true });
  const temporary = childPath(root, "staging-" + randomUUID());
  mkdirSync(temporary);
  try {
    for (const [name, bytes] of pkg.files) {
      const file = childPath(temporary, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, bytes, { flag: "wx" });
    }
    if (readPackage(temporary).digest !== pkg.digest)
      throw Error("Package copy did not verify.");
    renameSync(temporary, destination);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  return destination;
}

export function discover(directory) {
  mkdirSync(directory, { recursive: true });
  const packages = new Map(),
    issues = [];
  for (const name of readdirSync(directory).sort()) {
    try {
      modId(name);
      const pkg = readPackage(childPath(directory, name));
      if (pkg.manifest.id !== name)
        throw Error("The folder and mod ID must match.");
      packages.set(name, pkg);
    } catch {
      issues.push({
        id: name,
        message: "Invalid local package. Check its manifest, entry and files.",
      });
    }
  }
  return { packages, issues };
}
