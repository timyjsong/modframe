import { activate as mountPins } from "../index.js";
import { app } from "../../../framework/app.js";

export function activate({ settings, storage, signal }) {
  return mountPins({
    app,
    signal,
    showChatAction: settings.showChatAction,
    storage: { read: () => storage.read() ?? undefined, write: storage.write },
  });
}
