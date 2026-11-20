import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import plugin from "./plugins/rail-entry/plugin.json" with { type: "json" };

export const nativeMods = [
  {
    id: "rail-pins",
    name: "Rail Pins",
    version: plugin.version,
    description: "Keep shortcuts to local and SSH Codex chats on the sidebar.",
  },
];
export function modPreferences(dataRoot, installed = nativeMods) {
  const directory = path.join(dataRoot, "disabled-mods");
  const ids = new Set(installed.map((mod) => mod.id));
  function marker(id) {
    if (!ids.has(id)) throw Error("Unknown mod.");
    return path.join(directory, id);
  }
  function enabled(id) {
    return !existsSync(marker(id));
  }
  return {
    enabled,
    list: () => installed.map((mod) => ({ ...mod, enabled: enabled(mod.id) })),
    setEnabled(id, value) {
      const file = marker(id);
      if (value) rmSync(file, { force: true });
      else {
        mkdirSync(directory, { recursive: true });
        writeFileSync(file, "", { mode: 0o600 });
      }
    },
  };
}
