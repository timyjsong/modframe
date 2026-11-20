# Native sidebar entry experiment

**Desktop Mods** adds local Codex chats to ChatGPT's Explore menu. Open the manager, paste a local thread ID or a `codex://threads/…` link, enter a name, and choose **Save chat**. In Explore, use the saved entry's **Pin to sidebar** action. Select the entry to open the chat. If an updated entry has yet to appear in Explore, check again at the next normal launch.

The plugin stores the chosen names and thread IDs in its profile-specific plugin data directory. ChatGPT owns the rail buttons and their placement. Saving the same thread with a different name updates its label. Removing it in the manager removes its destination. This prototype accepts local Codex threads. Private ChatGPT conversation navigation, automatic renames, activity indicators, and dragging a chat onto the rail remain separate milestones.

## Check the entry from your usual Windows session

The headless development profile has its own plugin installation. From the repository root in PowerShell, build the sample and install it there:

```powershell
npm --prefix experiments/native-rail ci
npm --prefix experiments/native-rail run build
$previousCodexHome = $env:CODEX_HOME
try {
    $env:CODEX_HOME = Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development/codex'
    codex plugin marketplace add (Resolve-Path experiments/native-rail).Path
    if ($LASTEXITCODE -ne 0) { throw 'Marketplace registration failed.' }
    codex plugin add rail-entry@desktop-mods-experiments
    if ($LASTEXITCODE -ne 0) { throw 'Plugin installation failed.' }
} finally {
    $env:CODEX_HOME = $previousCodexHome
}
npm run test:native:entry
```

The test requires the signed-in development profile described in the [project README](../../README.md#verification). It looks for a pinned **Desktop Mods** button or opens the app's **Explore** menu and selects the installed entry. It checks that ChatGPT opens the plugin's guest view. It leaves the account's pin order alone and keeps the renderer mod bundle out of this test.

## Check the original Start entry

For a cold launch use a Windows profile where the experiment is intended to be available in normal use. ChatGPT can sync its sidebar preferences to the signed-in account.

1. Run `npm ci` and `npm run build` in this directory. The resulting marketplace contains the `.agents` and `plugins` directories. The installed server needs Node.js on the test user's PATH.
2. In that profile, run `codex plugin marketplace add .` from the built marketplace, followed by `codex plugin add rail-entry@desktop-mods-experiments`. Use the profile's normal Codex home.
3. After fully quitting ChatGPT at a convenient time, launch it from its original Start entry. Open **Explore → Desktop Mods**, or use the pinned entry if present. Record whether the plugin page opens, and whether an entry was already pinned.

For repeated builds, use [Windows Workbench](../../tools/windows-workbench/README.md). Its observer looks for the test button inside the native **App navigation** landmark and records whether the app was already running.

To remove the local experiment in the test session, run `codex plugin remove rail-entry@desktop-mods-experiments`, then `codex plugin marketplace remove desktop-mods-experiments`.

The plugin is contributed by this repository. It registers an app-only global entry per saved chat. Selecting one asks ChatGPT to open its local thread link through the MCP Apps SDK. Reading the shared page alone does not navigate. Run `npm test` in this directory to check persistence, isolation, renames, removal and the navigation result across server restarts.

[OpenAI global sidebar entries](https://developers.openai.com/plugins/build/extensions) · [Local plugin packaging](https://developers.openai.com/plugins/build/plugins)
