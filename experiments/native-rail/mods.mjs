import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import railPins from "../../mods/rail-pins/mod.json" with { type: "json" };

export const nativeMods = [
  {
    id: railPins.id,
    name: railPins.name,
    version: railPins.version,
    description: "Pin chats to the navigation rail.",
    details:
      "Drag a chat from the sidebar onto the rail to pin it. Click its icon to open the chat, drag it along the rail to reorder, or drag it away to unpin.",
  },
];

export function modPreferences(dataRoot, catalog = nativeMods) {
  const ids = new Set(catalog.map((mod) => mod.id));
  function file(group, id) {
    if (!ids.has(id)) throw Error("Unknown mod.");
    return path.join(dataRoot, group, id);
  }
  function write(group, id, value) {
    const destination = file(group, id);
    mkdirSync(path.dirname(destination), { recursive: true });
    const temporary = destination + "." + randomUUID() + ".tmp";
    try {
      writeFileSync(temporary, value, { flag: "wx", mode: 0o600 });
      renameSync(temporary, destination);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  function installed(id) {
    try {
      return readFileSync(file("installations", id), "utf8") === "installed";
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    // Earlier builds bundled Rail Pins. Keep existing pins and explicit disablement.
    return (
      id === "rail-pins" &&
      (existsSync(path.join(dataRoot, "pins")) ||
        existsSync(file("disabled-mods", id)))
    );
  }
  function requireInstalled(id) {
    if (!installed(id)) throw Error("Install this mod first.");
  }
  function enabled(id) {
    return installed(id) && !existsSync(file("disabled-mods", id));
  }
  function showChatAction() {
    return !existsSync(file("hide-chat-action", "rail-pins"));
  }
  function flag(group, id, on) {
    if (on) write(group, id, "1");
    else rmSync(file(group, id), { force: true });
  }
  return {
    identify() {
      mkdirSync(dataRoot, { recursive: true });
      writeFileSync(
        path.join(dataRoot, "mod-manager.owner"),
        "mod-manager-v1",
        { mode: 0o600 },
      );
    },
    enabled,
    showChatAction,
    list: () =>
      catalog.map((mod) => ({
        ...mod,
        installed: installed(mod.id),
        enabled: enabled(mod.id),
        ...(mod.id === "rail-pins" ? { showChatAction: showChatAction() } : {}),
      })),
    setInstalled(id, value) {
      write("installations", id, value ? "installed" : "uninstalled");
    },
    setEnabled(id, value) {
      requireInstalled(id);
      flag("disabled-mods", id, !value);
    },
    setShowChatAction(value) {
      requireInstalled("rail-pins");
      flag("hide-chat-action", "rail-pins", !value);
    },
  };
}
