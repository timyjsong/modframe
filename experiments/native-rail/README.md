# Native sidebar entry experiment

This plugin advertises one global entry named **Desktop Mods**. ChatGPT owns its button, placement, and pin state. Opening it displays a small page that connects to the host through the MCP Apps SDK.

## Build and install for a test account

Use a dedicated Windows user and ChatGPT test account. The desktop app can sync sidebar customization to the signed-in account. Building this directory alone does not install the plugin.

1. Run `npm ci` and `npm run build` in this directory. The resulting marketplace contains the `.agents` and `plugins` directories. The installed server needs Node.js on the test user's PATH.
2. In the test Windows session, run `codex plugin marketplace add .` from the built marketplace. Then run `codex plugin add rail-entry@desktop-mods-experiments`. Both commands use the test user's normal Codex home.
3. Open **ChatGPT** from its original Windows Start entry. Sign in with the test account. Look for **Desktop Mods** on the narrow rail, then in the app's sidebar customization menu. Record whether pinning it once is necessary. If pinned, collapse the wide panel and open the item. The page should say “The native sidebar opened this plugin.”
4. Quit ChatGPT in the test session and reopen it from Start. Verify that the narrow rail still shows the item, that clicking it opens the test page, and that the app requests no connection approval.

To remove the experiment in the test session, unpin the item, run `codex plugin remove rail-entry@desktop-mods-experiments`, then `codex plugin marketplace remove desktop-mods-experiments`.

The packaged backend discovered the tool and served its HTML in a disposable Codex home. That HTML completed its MCP Apps handshake in a headless browser test host. A fresh signed-out desktop profile showed the sign-in screen and no rail. The original Start-entry and signed-in visibility checks require a separate interactive Windows session.

[OpenAI global sidebar entries](https://developers.openai.com/plugins/build/extensions) · [Local plugin packaging](https://developers.openai.com/plugins/build/plugins)
