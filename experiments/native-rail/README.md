# Native sidebar entry experiment

This plugin advertises one global entry named **Desktop Mods**. ChatGPT owns its button, placement, and pin state. Opening it displays a small page that connects to the host through the MCP Apps SDK.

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

The plugin is a sample contributed by this repository. The host's sidebar integration is supplied by ChatGPT. The sample exercises opening a plugin page. The existing Rail Pins renderer needs a separate integration to add individual chats to the host rail on a normal launch.

[OpenAI global sidebar entries](https://developers.openai.com/plugins/build/extensions) · [Local plugin packaging](https://developers.openai.com/plugins/build/plugins)
