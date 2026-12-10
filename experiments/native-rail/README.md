# Mod Manager in the native development profile

Historical development experiment. This is not the current installation path;
use [Windows installation](../../docs/windows-installation.md) for Modframe.
The separate experiment lockfile is still audited in CI while this code remains
in the repository.

Open **Explore → Mod Manager → Library → Rail Pins → Install**. Close the manager, then drag a chat's sidebar title onto the narrow rail. Click its icon to return to the chat. Drag the icon along the pin section to reorder it, or away from the rail to unpin it. Open **Installed → Rail Pins → Settings** to disable the mod and re-enable it with its saved pins.

The installation adds only **Mod Manager** to Explore. Rail Pins places the chat buttons in its own **Pinned chats** section inside the narrow rail, below the existing pins. The manager's guest serves the catalog, mod details and settings. In the isolated development session, the runner reads the plugin's local preferences and mounts Rail Pins in the app's main renderer. Opening a mounted chat uses its native sidebar control. This build verifies local Codex chat navigation. Remote Codex, regular ChatGPT chats, and rail gestures after an ordinary Windows Start launch still need qualification on this integration.

## Install in the development profile

Run these commands from the repository root on Windows with Node.js 22+, the Codex CLI and the ChatGPT desktop package installed. The development profile has its own plugin installation and sign-in.

```powershell
npm ci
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
npm run desktop:dev
```

Sign into the development window on first use. Reuse the same profile with `npm run desktop:dev`. The additional renderer connection belongs to the development runner. The Windows package, Start entry and everyday profile keep their normal configuration.

## Repeat the acceptance checks

With the development window closed, `npm run test:native:entry` verifies that the native Explore entry or its pinned button opens Mod Manager. This check uses the plugin alone.

For `npm run test:native:install`, the signed-in development sidebar needs two disposable local chats named **Rail Pins panel example** and **Rail Pins navigation control**. Leave the former unpinned. The test installs from the real catalog, closes the page, drags the chat onto the rail, clicks it twice after switching away, disables and re-enables the mod, then drags the pin away. It checks Explore with a pin present. All input stays inside the spawned headless window.

If several local chats share the disposable target's name, the test runner accepts its UUID in `MOD_MANAGER_TEST_THREAD`. This selector is for automated fixtures.

For a previously pinned fixture, `node scripts/desktop-dev.mjs --native-session-pin` checks repeat navigation on the running development renderer. To exercise a connected SSH host, use a pinned chat named **Rail Pins remote example** and pass `--remote-pin`. Both checks use **Rail Pins navigation control** to switch away.

## Test ordinary Windows launch separately

The registered plugin can expose Mod Manager independently of the development runner. The [Windows investigation](../../docs/windows-launch-and-updates.md) tracks startup, updater and gesture acceptance separately. [Windows Workbench](../../tools/windows-workbench/README.md) can check the original Start entry in a dedicated Windows session.

To remove the experiment from the development profile, use the same development `CODEX_HOME` as above and run `codex plugin remove rail-entry@desktop-mods-experiments`, then `codex plugin marketplace remove desktop-mods-experiments`.
