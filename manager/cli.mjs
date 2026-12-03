import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { importPackage } from "./package-library.mjs";
export { importPackage } from "./package-library.mjs";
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
