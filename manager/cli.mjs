import { existsSync, readdirSync, renameSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { childPath, readPackage, publishPackage } from "./files.mjs";
import { diagnose } from "./doctor.mjs";

export function locateDataRoot(codexHome) {
  const parent = path.join(codexHome, "plugins/data/agent-plugins");
  const folders = existsSync(parent)
    ? readdirSync(parent, { withFileTypes: true })
    : [];
  const matches = folders.filter(
    (folder) =>
      folder.isDirectory() &&
      existsSync(path.join(parent, folder.name, "mod-manager.json")),
  );
  if (matches.length !== 1)
    throw Error(
      "Open the installed Mod Manager once, or use --data to select its data directory.",
    );
  return path.join(parent, matches[0].name);
}

export function importPackage(source, dataRoot) {
  if (!path.isAbsolute(dataRoot))
    throw Error("An absolute profile data directory is required.");
  const pkg = readPackage(path.resolve(source));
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

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    const args = process.argv.slice(2);
    const index = args.indexOf("--data");
    const codexHome = args.includes("--development")
      ? path.join(
          process.env.LOCALAPPDATA,
          "CodexDesktopMods/Development/codex",
        )
      : process.env.CODEX_HOME || path.join(homedir(), ".codex");
    const dataRoot =
      index >= 0
        ? args[index + 1]
        : process.env.MOD_MANAGER_DATA || locateDataRoot(codexHome);
    if (!dataRoot || !path.isAbsolute(dataRoot))
      throw Error("Use --data with the plugin data directory.");
    if (args[0] === "doctor")
      console.log(JSON.stringify(diagnose(dataRoot), null, 2));
    else if (args[0] === "import" && args[1] && args[1] !== "--data")
      console.log(JSON.stringify(importPackage(args[1], dataRoot)));
    else
      throw Error(
        "Usage: node manager/cli.mjs <doctor | import PACKAGE_DIRECTORY> [--development | --data DIRECTORY]",
      );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
