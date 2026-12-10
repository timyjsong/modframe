# Native Windows launch and updates

The current implementation uses the native plugin for Mod Manager and a per-user Windows activation-event task for the version-qualified renderer adapter. Rail Pins is an independently installed mod. The helper exits after startup; no custom launcher, persistent launch watcher, package overlay or vendor-file patch is installed. See [installation](windows-installation.md) and [native attachment](../manager/native/README.md) for the current mechanism. Earlier investigations below are historical.

## December 6, 2026 vendor update

The user updated ChatGPT normally from `26.1123.13983.0` to `26.1201.5006.0` with Mod Manager 0.15.8 installed. Read-only inspection found the new native package running with an update-attempt argument and no debugging arguments. The original activation task still ran, but the old adapter rejected the new package before attachment. Offline diagnostics found valid Rail Pins settings and package data; ChatGPT remained usable. This is an observed real update and conservative compatibility failure, not evidence that mods automatically survive a vendor update.

Version 0.15.10 rebuilds against the new runtime hash and matching V8 headers. An initial development launch with the plugin backend disabled mounted Rail Pins, but its event helper reported a timeout before runtime initialization completed. The release extends the bounded event-helper readiness interval and keeps a three-minute Windows task ceiling. Two subsequent no-debugging native package launches passed, followed by real-rail interactions and the dashboard audit. The everyday installation was updated without restarting ChatGPT or changing saved mod data; acceptance after the user's normal relaunch remains pending. Qualification and rollback details are recorded in the [changelog](../manager/CHANGELOG.md).

## Earlier plugin-only milestone (0.11.0)

The earlier Mod Manager milestone used the official plugin backend and dashboard, with Rail Pins and main-renderer integration parked. Version 0.11.0 added the ordinary-user installer, isolated mod workers and complete platform removal. Native checks covered the dashboard, manager failure isolation, the uninstall confirmation and the absence of its Explore entry after relaunch in the signed-in development profile. A separate headless packaged-alias launch initialized it without debugging arguments and retained two installed background fixtures. No modification package, custom launcher or Windows helper registration was needed for that plugin-only scope.

The user has confirmed the platform dashboard after an ordinary app restart. Main-renderer integration on that launch path remains unqualified. The development runner reaches the renderer through a local debugging connection. A later prototype loaded a rail marker through a native startup module in an isolated runtime copy, with debugging disabled. Separately, a Windows modification package redirected a version-specific file read in a synthetic packaged app. Combining those mechanisms in the registered ChatGPT package requires signed installation, removal and update qualification. See the [native loader findings](native-loader-findings.md).

## December 3, 2026 compatibility check

The everyday app is running native package `26.1123.13983.0` without debugging arguments, and the user reports that its update spinner issue is no longer present. The existing 0.11.0 development installation initialized from the packaged alias without debugging and passed its dashboard and independent-mod checks on this newer host. Disposable installation, Doctor, removal and recovery checks also passed. Broken manager state did not prevent native app navigation. These observations establish post-update compatibility for the plugin backend; they do not constitute a controlled updater installation or original Start-entry check for the platform.

The ordinary Node attach mapping remains absent from the current app's browser, renderer and NodeService processes; ordinary Node descendants expose it as a positive control. No debugger was enabled by that read-only probe. The native sidebar remains blocked by the global-page layout, including for a minimal plugin. See the [reproduction report](host-sidebar-reproduction.md). Those checks left the installed versions unchanged.

Later on December 3, the user deferred the sidebar toggle and the verified 0.11.0 platform replaced the everyday 0.8.1 prototype. Native registration and offline diagnostics passed while the everyday ChatGPT process stayed running. The user then restarted ChatGPT and confirmed the dashboard; read-only process inspection showed the native package without debugging arguments. This confirms ordinary relaunch and discovery for the platform, while the full launch-path matrix and a vendor update with it installed remain separate checks. The additional [host page controls](host-page-controls.md) are unresolved UI requirements.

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

Keep the explicit connection in the development runner. Qualify a production loader by demonstrating one manager-owned rail item on a cold launch from the original Start entry. The demonstration needs to use the normal profile, preserve package identity, and work without editing shortcuts or requesting approval on each launch. Internal runtime hooks and Windows loading mechanisms are eligible for investigation. Document their compatibility dependencies and verify the original launch and update flows.

## Sidebar plugin on package 26.1117.3838.0

After the package changed from `26.1111.2228.0` to `26.1117.3838.0`, the everyday app was running the newer version without a remote-debugging argument. The plugin was installed only in a separate signed-in development profile. In that profile, ChatGPT listed **Desktop Mods** under **Explore** and opened an Electron guest view titled **Desktop Mods** when selected. The test observed this through the development connection without loading the renderer mod bundle or changing the account's rail pins. The test app also logged that its own updater was disabled.

This establishes host discovery and navigation to a local plugin. Cold activation through the original Start entry with the plugin installed, updates with the manager installed, and individual session pins on that path each need their own verification. Repeat the sidebar check with `npm run test:native:entry` after the [development plugin setup](../experiments/native-rail/README.md).

With native plugin 0.4.0, the signed-in development app opened **Installed mods** and showed the saved test chat in a separate **Rail Pins** settings dialog. Selecting its destination from the native menu opened the intended conversation. After switching to a second synthetic chat, selecting the first destination again returned to that conversation. Both checks verified the active sidebar row and that the plugin view dismissed. The test left host rail placement alone. Clicking a physically pinned session destination on an ordinary Start launch remains an open check.

Testing the standalone implementation against the same app build produced different results. Clicking its session icon left the active chat unchanged, while clicking the host's chat row selected it. The row title now sits inside a button, which the standalone drag handler excludes. Dragging that title onto the rail added nothing. Dragging an existing standalone pin away removed it.

An actual pinned button exposed a separate issue in 0.4.0. On a return visit the host could reopen the plugin page without invoking its entry tool again. An isolated trace recorded two resource reads and one entry invocation. In 0.5.0 each pin has its own resource address. The active page looks up its destination when opened. In the signed-in development profile, two clicks on the same rail icon, each preceded by opening a different chat, selected the exact local fixture thread and host. The original host rail order was restored.

## Which native contracts own each feature?

| Feature | Integration to use | Compatibility check |
| --- | --- | --- |
| Windows startup, shutdown and updates | Install the manager as a local plugin and let the packaged application start it. | Launch the original Start entry and test an actual vendor update. The development harness uses explicit flags only in its isolated process. |
| Manager, settings and chat actions | Use the documented global and thread plugin entrypoints. The manager owns each mod’s enabled preference and its settings dialog. | Open the manager and the current-chat action independently. Disabling a mod preserves its data. |
| Local and remote conversation navigation | Send a Codex thread link through the plugin SDK. Package 26.1117.3838.0 parses an optional `hostId`. When it is absent, the router can look up the thread among connected hosts in its own catalog. | A visible active conversation must match the intended thread and host after the first click and after switching away and clicking again. |
| Chat titles and running state | The documented app-server `thread/read` and `thread/list` provide metadata for the server being queried. Resolve metadata from the owning host. | Rename a saved chat and finish a turn in the background. A local lookup failure must never silently substitute a different host. |
| Narrow-rail placement, drag and badges | ChatGPT owns its existing rail buttons. Rail Pins owns the chat buttons and their order in a separate section inside that rail. ChatGPT's built-in chat pinning uses the wider sidebar. The documented plugin API currently exposes neither a drop handler for chat rows nor an unread or running badge for arbitrary destination buttons. | Test each affordance on the narrow rail. Keep independent settings and saved data usable when a rail feature is unavailable. |

In 0.6.0 the SSH picker reads the active profile’s native sidebar catalog. The desktop schema is an internal compatibility dependency isolated in `desktop-catalog.mjs`. Changes to the schema may require updating the picker. Saved SSH pins retain their host-qualified links independently of the catalog. In the signed-in development profile, a chat saved through the picker survived a relaunch. Two clicks on its native rail button each returned from a local chat to the exact SSH thread and host and dismissed the plugin view. The test removed its temporary pin and verified the original rail order. Ordinary ChatGPT conversations still need their own navigation path.

The [OpenAI desktop extension reference](https://developers.openai.com/plugins/build/extensions) describes the supported plugin surfaces. The [Codex app-server reference](https://learn.chatgpt.com/docs/app-server) documents thread metadata and the built-in Pinned section.

In 0.7.0, the development profile’s native Desktop Mods page passed the library, details, install, enable-state and settings checks. With Rail Pins installed and the Mod Manager page no longer visible, the test dragged a disposable sidebar chat onto the narrow rail. It verified both pointer endpoints and compared the native destination list before and after release. The drop created no destination. In this build the rail's drag handler sorts existing navigation items. The published plugin entrypoints give the mod its own views, with no documented subscription to this host gesture. Direct pinning and drag-away remain daily-use acceptance checks.

## Development milestone in 0.8

The native plugin now exposes one global destination, **Mod Manager**. Its guest uses the host theme and follows the built-in Plugins catalog for discovery, details and settings. The development runner watches the manager's per-profile preferences and applies Rail Pins to its own running renderer. Saved pin identities include their owning host. A mounted chat opens through its native sidebar row.

The signed-in development test installed Rail Pins, left the Mod Manager page and dragged a local Codex chat onto the narrow rail. Its button appeared in **Pinned chats**, below the existing rail buttons, and remained reachable after the wider sidebar collapsed. Two clicks from another chat returned to the intended chat and host. Disabling and re-enabling restored the saved pin, and dragging it away removed it. The existing rail buttons kept their order. Of the items supplied by this installation, only Mod Manager appeared in Explore. These gestures currently depend on the development connection. A stock Start launch and vendor-driven update remain separate release checks.

## Plugin-only launch and the native drop

On Windows package `26.1117.3838.0` the packaged executable started the installed Mod Manager server in the signed-in development profile with no debugging arguments. The server refreshed its own initialization marker after the new process started. The test launched the package alias headlessly with a separate profile. Cold activation by clicking the original Start entry remains a separate acceptance check.

In a second run, the native Mod Manager guest installed Rail Pins. With the Mod Manager page no longer visible, the test dragged a disposable local chat from its sidebar title onto the narrow rail. It observed pointer-down on the title and pointer-up over the rail. There was no browser drag-start event and no new chat button. The test driver only supplied input and observed the page. It verified that neither the development rail implementation nor standalone Rail Pins was active. The same fixture passed install, drag, navigation, toggle and unpin when the development implementation was active.

The inspected rail reorder handler resolves both the dragged ID and the target ID against the list of existing navigation destinations. A chat row outside that list cannot become a new destination through that handler. The [plugin extensions reference](https://developers.openai.com/plugins/build/extensions) exposes a sidebar app entry, a conversation panel and other plugin surfaces. It describes no way for a plugin to mount a section in the main rail or listen for drops there. [Plugin lifecycle hooks](https://developers.openai.com/plugins/build/plugins#bundled-mcp-servers-and-lifecycle-hooks) run at Codex lifecycle events and have their own trust flow.

Keep discovery, settings and installation in the native plugin. Rail Pins handles chat drags and mounts **Pinned chats** below the existing pins inside the rail. The remaining startup requirement is a way to load that UI in the main ChatGPT window after launch from the original Start entry. Starting the manager’s plugin server only establishes that its own views can be served.

To repeat, close the development app and use the [signed-in test fixtures](../experiments/native-rail/README.md#repeat-the-acceptance-checks). Run the checks sequentially from the repository root.

```powershell
powershell.exe -NoProfile -File tools/windows-workbench/plugin-start.ps1
npm run probe:native:drop
npm run test:native:install
```

The first command checks initialization with debugging disabled. The second uses a headless UI driver with the product renderer integration absent and exits unsuccessfully when the drop creates no pin. The third runs the positive control with the development integration.

### Loading Rail Pins after an ordinary launch

The registered manifest for Windows package `26.1117.3838.0` declares no Windows app extension host. That rules out installing Rail Pins as an add-on discovered through that Windows mechanism for this package version. Electron also requires the application to load its chosen browser extensions into each session. [Windows app extensions](https://learn.microsoft.com/en-us/windows/apps/develop/launch/app-extensions) · [Electron extension support](https://www.electronjs.org/docs/latest/api/extensions)

The community Codex Script Loader illustrates a different tradeoff. It activates the Store package itself, then loads renderer mods. Its documentation leaves update controls and installation with Codex, but the user starts the loader. That design demonstrates renderer mods with the packaged app and does not establish that mods load when the user starts ChatGPT from its original Start entry. [Codex Script Loader for Windows](https://github.com/JHees/codex-script-loader#windows-runtime)

### Earlier experiment with a plugin entry for each chat

On package `26.1117.3838.0`, a test in the signed-in development profile sent two different local chat links from the same Mod Manager guest using the MCP Apps open-link request. Each request selected the exact disposable chat and owning host. The ordered list of native rail destination IDs stayed identical across both visits. Explore continued to list Mod Manager and neither chat. The app's own **Pin chat** button then marked one fixture's sidebar row as pinned. The narrow rail still had the same destinations. The test restored the fixture.

The installed app derives a local plugin destination's identity from the connector or server, tool and entrypoint type. The chat URL and UI resource URI do not distinguish rail destinations. Both the narrow rail and Explore consume the available destination list. Giving each chat its own global tool, as in the earlier experiment, also gives it an Explore listing. Removing that destination from the available list removes what the rail would render for its ID.

The shared destination list explains why the earlier experiment exposed chats in Explore. Rail Pins avoids that coupling by keeping each chat’s identity and order in the mod. Clicking a chat button can still use the app’s own navigation.

The drop check looks for the chat button in **Pinned chats**, below the existing rail pins. It checks navigation, the Explore menu and the order of the existing rail buttons. The same placement check runs with the development integration active. Passing in that profile verifies the UI. Ordinary Windows startup and an actual in-app update require their own checks.

## Startup mechanisms investigated on November 20, 2026

The installed package identifies its runtime as Owl in `resources/owl-electron-app.json`. The main executable loads a Chromium runtime and provides Electron-compatible APIs to the desktop JavaScript. Standard Electron loading options require verification on this runtime.

In the dedicated signed-in profile, the packaged alias launched headlessly with debugging arguments absent and the test app's updater disabled. Mod Manager initialized. The following checks then examined possible ways to load a renderer adapter.

| Candidate | Observed result |
| --- | --- |
| Node attach after startup | The browser process and its Chromium children, including the NodeService utility process, exposed no `node-debug-handler-<pid>` mapping. Ordinary Node child processes did expose mappings, providing a control for the read-only inspection. This build therefore offers no observed Node attach handler in the processes hosting the desktop UI. |
| Node environment preload | Supplying `NODE_OPTIONS=--require=<marker module>` only to the development process produced no marker record, although Mod Manager initialized. The same marker module worked in a standalone Node control. |
| Persistent Chromium debugging preference | Upstream Chromium starts the server enabled by this preference in approval mode. Each incoming connection requires approval. This provides evidence about the underlying implementation and needs runtime verification for Owl. [Chromium implementation](https://github.com/chromium/chromium/blob/main/chrome/browser/devtools/remote_debugging_server.cc) |
| Windows modification package | A disposable package was activated through its registered application ID before and after installing a modification package. Both launches read the main package's original startup marker. Updating the main fixture from version 1 to 2 succeeded and the next launch read version 2's marker. The same-relative-path file in the modification package did not intercept this read. Both fixture packages were removed. [Microsoft modification packages](https://learn.microsoft.com/en-us/windows/msix/modification-packages) |

The first modification-package experiment used a separate synthetic application because a modification package targeting ChatGPT would apply across its profiles. Its unsigned executable package required the user's approved administrator registration. The fixture read a file through its installation directory. It did not test VFS redirection, ChatGPT's loader, or the vendor updater. Activation was initiated by the elevated test runner and the fixture did not record its own token. The [follow-up experiment](native-loader-findings.md#windows-file-redirection) recorded ordinary-user activation and tested VFS paths.

Product installation must work as a standard Windows user. A development fixture's need for elevation does not qualify the product installer. Microsoft documents unsigned content-package installation without elevation, but an attempted content-only main fixture was rejected with `ERROR_UNSIGNED_PACKAGE_INVALID_CONTENT`. Declaring it as a resource package changed the failure to a missing main-package dependency. The SDK also rejects combining `ResourcePackage` with `MainPackageDependency`. These checks did not establish an administrator-free modification-package installation.

For distribution, Microsoft requires a signing certificate trusted by the device. Publicly trusted code signing avoids asking users to install a development certificate. A product candidate still needs an ordinary-user installation test against the intended ChatGPT package, followed by removal and update checks. [Unsigned development packages](https://learn.microsoft.com/en-us/windows/msix/package/unsigned-package) · [Package signing](https://learn.microsoft.com/en-us/windows/msix/package/signing-package-overview)

Overriding the entire desktop JavaScript archive could leave an older application body active after a vendor update. Any design using a file overlay must address that version mismatch before deployment. The installation adds only Mod Manager to Explore, while the renderer adapter mounts the mod's Pinned chats section.

## Acceptance test for a real update

The development runner and alias probe set `CODEX_SPARKLE_ENABLED=false` in their child processes. The inspected Windows build uses that flag for its in-app Store updater. A separate profile isolates renderer data, but launching the updater from either profile can replace a Store job for the same package. Recheck the flag when the vendor build changes.

Use a disposable Windows machine or VM on the normal release channel. A separate chat profile on the same Windows installation still shares the installed app package.

1. Start with a vendor version eligible for an update. Record the package family and version, app build, and channel. Verify a stock launch and update offer as a baseline. Keep a VM snapshot so the candidate integration can be tested against the same transition.
2. Enable the candidate integration, pin one synthetic chat, and leave a second mod disabled. Cold-launch separately from Start, an existing taskbar pin, a fresh pin from Start, and the vendor executable in its normal activation context. Record package identity, whether the manager loaded exactly once, and whether chat navigation works.
3. Use the app's own update notification or **Help → Check for Updates** to accept the offered release. Let the vendor updater install and relaunch it. Record both versions again and confirm the same package family and normal profile.
4. Check that the synthetic chat, pin, and disabled-mod preference survived. Verify the native rail, menus, and another update check. Exercise a missing mod capability and confirm the remaining features and native chat still work. Repeat the cold-launch checks on the new version.

An availability result of `up_to_date` leaves the install-and-relaunch check pending. Record the old and new versions when that check passes.
