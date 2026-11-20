# Native sidebar entry experiment

This plugin advertises one global entry named **Desktop Mods**. ChatGPT owns its button, placement, and pin state. Opening it displays a small page that connects to the host through the MCP Apps SDK.

## Build and install for a test account

Use a dedicated Windows user. The same ChatGPT account can be used for read-only discovery. The app can sync its own sidebar pinning and ordering to the signed-in account. Keep those controls untouched when testing against an everyday account.

1. Run `npm ci` and `npm run build` in this directory. The resulting marketplace contains the `.agents` and `plugins` directories. The installed server needs Node.js on the test user's PATH.
2. In the test Windows session, run `codex plugin marketplace add .` from the built marketplace. Then run `codex plugin add rail-entry@desktop-mods-experiments`. Both commands use the test user's normal Codex home.
3. In the dedicated Windows session, launch **ChatGPT** from its original Start entry and sign in. Check whether **Desktop Mods** appears on the narrow rail. Finding the plugin in customization alone leaves rail visibility unverified.

For repeated builds, use [Windows Workbench](../../tools/windows-workbench/README.md). Its observer looks for the test button inside the native **App navigation** landmark and records whether the app was already running.

To remove the local experiment in the test session, run `codex plugin remove rail-entry@desktop-mods-experiments`, then `codex plugin marketplace remove desktop-mods-experiments`.

The packaged backend discovered the tool and served its HTML in a disposable Codex home. That HTML completed its MCP Apps handshake in a headless browser test host. A fresh signed-out desktop profile showed the sign-in screen and no rail. The original Start-entry and signed-in visibility checks require a separate interactive Windows session.

[OpenAI global sidebar entries](https://developers.openai.com/plugins/build/extensions) · [Local plugin packaging](https://developers.openai.com/plugins/build/plugins)
