# Native sidebar entry experiment

Open **Desktop Mods → Explore mods → Rail Pins → Install**. The **Installed** page has an enable switch and settings for each configurable mod. The catalog ships with the manager. Profiles with saved Rail Pins or an explicit disable preference retain their previous installation.

To use Rail Pins, open **Rail Pins** from ChatGPT’s **Explore** menu. Choose **Local** or **Remote (SSH)**, search by title and select **Save**. Use **Pin to sidebar** beside the saved chat in Explore. Clicking its rail icon opens the chat on its original host. The SSH host must be connected in Codex. Disabling or uninstalling Rail Pins preserves its saved chats. ChatGPT may refresh visible entries on the next launch.

From an open local Codex chat, select **Show tabs → New tab → More tools and shortcut options → Rail Pins → Save this chat**. The plugin gets the chat's identity and title from Codex. In Explore, use **Pin to sidebar** beside the saved chat to keep it on the narrow rail.

Use Rail Pins’ **Remote (SSH)** picker for SSH chats. With the plugin installed in the Windows development profile, the SSH chat’s own tools menu did not list Rail Pins.

Rail Pins stores saved chats in the profile-specific plugin data directory. Local summaries come from the local Codex app-server. For SSH, it reads title, thread ID and host ID from the desktop sidebar’s own SQLite catalog and passes a host-qualified thread link to the app. This read-only adapter depends on the desktop schema and a Node runtime with `node:sqlite`. ChatGPT owns connections, navigation, rail placement and reordering. Removing a saved chat in Rail Pins removes its destination. Regular ChatGPT conversations, automatic title updates, selection and activity indicators, drag-to-pin, and drag-away remain open.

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

To test a session icon already pinned to the narrow rail, use two disposable chats in the development profile. Name them `Rail Pins panel example` and `Rail Pins navigation control`. Save the former with the development plugin and use ChatGPT’s **Pin to sidebar** action. Run `node scripts/desktop-dev.mjs --native-session-pin` from the repository root. The check switches away and clicks the actual pin twice, verifies the active thread and host, and checks that the plugin view dismissed. It leaves rail placement alone. To check a connected remote host, use a pinned fixture named `Rail Pins remote example` and add `--remote-pin`.

## Check the original Start entry

For a cold launch use a Windows profile where the experiment is intended to be available in normal use. ChatGPT can sync its sidebar preferences to the signed-in account.

1. Run `npm ci` and `npm run build` in this directory. The resulting marketplace contains the `.agents` and `plugins` directories. The installed server needs Node.js on the test user's PATH.
2. In that profile, run `codex plugin marketplace add .` from the built marketplace, followed by `codex plugin add rail-entry@desktop-mods-experiments`. Use the profile's normal Codex home.
3. After fully quitting ChatGPT at a convenient time, launch it from its original Start entry. Open **Explore → Desktop Mods**, or use the pinned entry if present. Record whether the plugin page opens, and whether an entry was already pinned.

For repeated builds, use [Windows Workbench](../../tools/windows-workbench/README.md). Its observer looks for the test button inside the native **App navigation** landmark and records whether the app was already running.

To remove the local experiment in the test session, run `codex plugin remove rail-entry@desktop-mods-experiments`, then `codex plugin marketplace remove desktop-mods-experiments`.

The plugin registers an app-only global entry and a distinct UI resource for each saved chat. ChatGPT can reopen that resource without calling the entry tool a second time. When the view becomes visible, it resolves its opaque pin key against the current saved pins and asks the host to open the thread. Disabling the mod or removing a pin also disables navigation from a stale view. Run `npm test` in this directory to check persistence, resource identity, removal and mod isolation across server restarts.

[OpenAI global sidebar entries](https://developers.openai.com/plugins/build/extensions) · [Local plugin packaging](https://developers.openai.com/plugins/build/plugins)
