# Native Windows launch and updates

The development runner starts the vendor app with a local debugging connection. Ordinary Windows launch is still an open release requirement. A helper can observe that ChatGPT started, but the current manager also needs a way to reach its renderer.

## What we verified on November 19, 2026

Windows registered the `OpenAI.Codex` package at version `26.1111.2228.0`, its Start entry, and its `chatgpt-desktop.exe` execution alias. We launched the alias twice, each time with a fresh headless profile. Both launched processes had the expected package family and started a renderer.

| Alias launch | Connection file in the test profile |
| --- | --- |
| Without the development connection arguments | Absent through eight seconds after observing a renderer |
| With the development connection arguments | Present and contained a valid port and browser route |

The control isolates the effect of the arguments from the package identity. An earlier manual launch from the vendor's original Start result also had the correct identity and lacked the connection arguments. A shortcut configured with those arguments can load the standalone mod. Existing and freshly pinned native taskbar entries still need independent acceptance checks.

To repeat the comparison on Windows, run the following from the repository as the signed-in user. The probe checks the package identity of each process it starts, observes only its temporary profile, and cleans up after both launches.

```powershell
powershell.exe -NoProfile -File tests/windows-activation.ps1
```

The running app's own updater returned `up_to_date` on the production channel for **app version 26.1111.21308, build 27194**. The Windows package version above is a separate identifier. This confirms a working availability check in the existing installation. It did not exercise the framework across an update.

## Where a native integration could fit

- **ChatGPT plugin extensions** offer a global sidebar entry that opens a plugin and an entry for its settings. Either could be useful for the manager UI. The documented contract has no entry for a pinned native chat with navigation, drag-and-drop, and per-chat activity. [OpenAI plugin extension reference](https://developers.openai.com/plugins/build/extensions)
- **Windows app extensions** need the host to declare and load the extension. The inspected ChatGPT manifest has zero `AppExtensionHost` declarations. It declares an extension as a provider, a separate role. [Microsoft app extension model](https://learn.microsoft.com/en-us/windows/apps/develop/launch/app-extensions)
- **MSIX modification packages** can deliver customizations separately from a vendor package. This would be worth testing if ChatGPT exposes a documented setting or add-in that it reads during ordinary startup. Packaging files separately does not itself establish that the app will load the manager. [Microsoft modification packages](https://learn.microsoft.com/en-us/windows/msix/modification-packages)

Keep the explicit connection in the development runner. Before building an installer or startup watcher, demonstrate one manager-owned rail item on a cold launch from the original Start entry. The demonstration needs to use the normal profile, preserve package identity, and work without editing shortcuts or requesting approval on each launch. A new vendor extension point would be a reason to repeat this investigation.

## Sidebar plugin on package 26.1117.3838.0

After the package changed from `26.1111.2228.0` to `26.1117.3838.0`, the everyday app was running the newer version without a remote-debugging argument. The plugin was installed only in a separate signed-in development profile. In that profile, ChatGPT listed **Desktop Mods** under **Explore** and opened an Electron guest view titled **Desktop Mods** when selected. The test observed this through the development connection without loading the renderer mod bundle or changing the account's rail pins. The test app also logged that its own updater was disabled.

This establishes host discovery and navigation to a local plugin. Cold activation through the original Start entry with the plugin installed, updates with the manager installed, and individual session pins on that path each need their own verification. Repeat the sidebar check with `npm run test:native:entry` after the [development plugin setup](../experiments/native-rail/README.md).

With native plugin 0.4.0, the signed-in development app opened **Installed mods** and showed the saved test chat in a separate **Rail Pins** settings dialog. Selecting its destination from the native menu opened the intended conversation. After switching to a second synthetic chat, selecting the first destination again returned to that conversation. Both checks verified the active sidebar row and that the plugin view dismissed. The test left host rail placement alone. Clicking a physically pinned session destination on an ordinary Start launch remains an open check.

Testing the standalone implementation against the same app build produced different results. Clicking its session icon left the active chat unchanged, while clicking the host's chat row selected it. The row title now sits inside a button, which the standalone drag handler excludes. Dragging that title onto the rail added nothing. Dragging an existing standalone pin away removed it.

## Acceptance test for a real update

The development runner and alias probe set `CODEX_SPARKLE_ENABLED=false` in their child processes. The inspected Windows build uses that flag for its in-app Store updater. A separate profile isolates renderer data, but launching the updater from either profile can replace a Store job for the same package. Recheck the flag when the vendor build changes.

Use a disposable Windows machine or VM on the normal release channel. A separate chat profile on the same Windows installation still shares the installed app package.

1. Start with a vendor version eligible for an update. Record the package family and version, app build, and channel. Verify a stock launch and update offer as a baseline. Keep a VM snapshot so the candidate integration can be tested against the same transition.
2. Enable the candidate integration, pin one synthetic chat, and leave a second mod disabled. Cold-launch separately from Start, an existing taskbar pin, a fresh pin from Start, and the vendor executable in its normal activation context. Record package identity, whether the manager loaded exactly once, and whether chat navigation works.
3. Use the app's own update notification or **Help → Check for Updates** to accept the offered release. Let the vendor updater install and relaunch it. Record both versions again and confirm the same package family and normal profile.
4. Check that the synthetic chat, pin, and disabled-mod preference survived. Verify the native rail, menus, and another update check. Exercise a missing mod capability and confirm the remaining features and native chat still work. Repeat the cold-launch checks on the new version.

An availability result of `up_to_date` leaves the install-and-relaunch check pending. Record the old and new versions when that check passes.
