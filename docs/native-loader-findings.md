# Native loader findings

## December 3: attachment without a file overlay

A newer [thread-scoped adapter](../manager/native/README.md) loaded from the existing native plugin backend in the packaged, headless development app. With no remote-debugging or inspector arguments, it mounted a synthetic button inside the actual rail. The temporary hook was removed, the helper exited, and the app remained running. This required no administrator prompt or package modification.

Qualification then exposed a lifecycle distinction: ChatGPT can replace its discovery MCP backend when the dashboard opens. The candidate now gives the app-scoped mod runtime its own process; dashboard backends connect as clients. Unknown package versions and runtime hashes are rejected before attachment. The candidate remains development-only, and a real vendor updater cycle and everyday Start-entry activation remain unqualified.

Cached plugin discovery also leaves some launches without a backend trigger. The user rejected an always-running watcher. A disposable ordinary-user Windows task successfully consumed the existing AppModel-Runtime package-activation event instead. Version 0.14.5 passed two sequential headless native-alias launches with the plugin backend disabled, the helper's own success record and Rail Pins mounted before opening Mod Manager. Both launches had no debugging arguments. The helper exited successfully, the task was removed and the development plugin setting was restored. The event was also present in the read-only log for the user's earlier native launch; that is evidence of the event source, not an end-to-end everyday deployment test.

The event path validates package identity and profile directly in the existing native helper. Earlier variants stalled in launch-time PowerShell package/process queries; merely seeing a runtime was not sufficient because a concurrent plugin backend could have attached it. The qualification now requires explicit completion from the event helper. No persistent task, watcher, package patch or everyday runtime change was installed.

The modification-package findings below are historical alternatives, not a prerequisite for this newer candidate.

Version 0.15 adds the activation task to the ordinary-user installer and removes it in both uninstall paths. Installation policy excludes already-running app processes. Disposable tests cover repeated installation, verified code restoration with current data preserved, task removal, corrupt-state recovery and unrelated-plugin preservation. The signed-in development test removed the platform with native Rail Pins active, kept ChatGPT navigation working, and verified that the next launch had no Explore entry or task. The original everyday Start registration is verified read-only; end-to-end acceptance awaits the user's normal restart. No additional activation through Windows Shell was attempted while the everyday app was running, because its foreground behavior and profile environment were not isolated.

## November 20: file overlay experiments

Experiments on November 20, 2026 established two separate pieces of a possible loader. Windows redirected a version-specific file read in a synthetic app. A native module adapter then loaded JavaScript and mounted a marker inside ChatGPT's actual rail in an isolated runtime copy. The original Start entry, administrator-free installation and native updater have not been qualified together.

The candidate has three responsibilities:

- Windows supplies the version-specific file overlay when it activates the vendor app.
- A small native adapter forwards the vendor module's exports and starts Mod Manager's renderer integration.
- The existing plugin supplies Mod Manager's dashboard. Mods own their UI, lifecycle and saved data. Rail Pins owns the Pinned chats section.

The loader adds no Explore entries. The intended user flow remains Explore → Mod Manager → install Rail Pins, followed by dragging chats directly onto the rail. These experiments exercised a marker, not that complete flow.

## Windows file redirection

A disposable main package contained two ordinary files and one file under `VFS/ProgramFilesX64`. A modification package supplied three counterparts:

1. A file at the same relative path under the modification package root.
2. A file under the same virtual Program Files path as the main package's VFS file.
3. A file under `VFS/ProgramFilesX64/WindowsApps/<main-package-full-name>/exact.txt`, targeting a version-specific path inside the main package.

Installation of the unsigned fixture used an explicitly approved administrator step. A separate, ordinary-user driver activated its registered application ID. Each launched fixture recorded its package identity and confirmed it was not elevated. The fixture had no window. The update replaced main package version 1 with version 2 while retaining the modification package.

| Read by the main app | Before overlay, version 1 | Overlay installed, version 1 | Main app updated to version 2 |
| --- | --- | --- | --- |
| Ordinary relative file | Vendor 1 | Vendor 1 | Vendor 2 |
| Shared VFS path | Vendor 1 | Modification | Modification |
| Exact version 1 package path | Vendor 1 | Modification | Vendor 2 |

The root-relative replacement did not intercept the read. Both VFS replacements did. The exact package-path replacement stopped applying when the version changed. This is evidence for version-scoped file redirection in a synthetic app. It does not establish executable-module redirection in ChatGPT or a successful vendor-driven update.

### Removal result needs a corrected rerun

The initial removal phase was invalid. Its cleanup query used `Get-AppxPackage` without `-PackageTypeFilter Optional`, so it skipped the modification package. The shared VFS read still returned the modification's content. Microsoft documents that the default query includes only Main and Framework packages. [Get-AppxPackage reference](https://learn.microsoft.com/en-us/powershell/module/appx/get-appxpackage#-packagetypefilter)

The local scripts now include Optional packages, verify registration after removal, and assert each phase's expected file values. Their syntax was checked. The corrected install/update/removal sequence has not been rerun. A subsequent ordinary-user query including Main, Optional and Resource packages found no remaining fixture packages after final cleanup. That final absence does not validate the earlier removal phase.

## Ordinary-user installation

With explicit permission, a separate text-only diagnostic modification package targeted the installed ChatGPT package. It contained one uniquely named text file, no executable code and no replacement for an existing file. The installer ran as an ordinary user and included immediate cleanup.

Windows rejected registration with `0x80073D2B` and the explanation, “an unsigned package must be a Main package.” No diagnostic package remained registered. A text-only optional package therefore did not provide the hoped-for unsigned, ordinary-user installation path on this machine.

A distributable modification package needs a certificate trusted by Windows. Installing a private development certificate is not an acceptable product prerequisite because product setup must be administrator-free. Publicly trusted signing is a candidate, subject to an actual ordinary-user installation test. Signing alone does not prove that attachment to ChatGPT will succeed. [MSIX package signing](https://learn.microsoft.com/en-us/windows/msix/package/signing-package-overview)

## Native startup adapter

The inspected Windows package was `26.1117.3838.0`. Its Owl runtime exposes Electron-compatible APIs. During startup, the main process loads `resources/native/windows-account.node`. That module exports a Node-API registrar, an API-version function and two COM entrypoints. It imports its Node-API functions from `chrome.dll`.

The prototype used a disposable runtime copy and the existing signed-in development profile. It preserved a byte-verified copy of the vendor native module beside an adapter. The adapter forwarded the vendor exports, called the original registrar and retained its result. After successful vendor registration, it used the runtime's Node-API functions to require an explicitly configured test bootstrap. Node-API's stable ABI reduces dependency on V8 internals, but does not make this particular host module or startup sequence a supported extension contract. [Node-API stability](https://nodejs.org/api/n-api.html#implications-of-abi-stability)

The bootstrap used the host's Electron-compatible `webContents` API to execute a small renderer probe. It waited for the actual navigation rail and appended one synthetic button inside it. The result recorded one button and confirmed that it was a descendant of the rail.

The child ran headlessly with a separate Chromium profile and app-data paths. Its updater was disabled. Its command line contained no remote-debugging or inspector flags. The test checked the launched executable and process identity and closed its own process afterward. No desktop input was used.

This confirms that the native entry can reach the actual renderer without a debugging connection in the copied runtime. The copy's `app.isPackaged` property was true, but that property is not evidence of Windows package identity. This was not an original Start-entry launch. The vendor JavaScript archive and installed package files were not edited.

A second test queued the same renderer probe and deliberately threw a synchronous error during bootstrap. The adapter cleared that error and returned the vendor registrar's result. The app still reached its rail and the queued probe mounted one button. This covers a bootstrap exception. Missing original modules, ABI changes, asynchronous failures and native crashes remain separate failure cases.

## Compatibility and release gates

This is a candidate for further qualification, not the selected production loader. The prototype depends on a vendor native module and can affect startup if forwarding or original-module recovery fails. A production adapter needs verified original-module recovery, explicit supported versions and local diagnostics before it is suitable for daily use.

Version-specific VFS paths have a useful property: an older overlay can become inactive when Windows installs a new package version. They also impose a release cost. A signed package cannot be edited locally without invalidating its signature, so each supported vendor package path needs a matching signed overlay release. Until then, the intended behavior is to leave the new vendor code active, retain mod data and report the unavailable adapter. This remains to be tested in ChatGPT.

The next qualification steps are:

1. Rerun the synthetic install/update/removal fixture with the corrected Optional-package queries and assertions.
2. Verify signed modification-package installation and removal as an ordinary user, without importing a development trust certificate.
3. Combine version-specific native-module redirection and the adapter in a disposable ChatGPT installation. Verify that the original Start entry loads one rail marker while retaining the vendor package identity.
4. Replace the marker with the existing renderer integration and run install, toggle, drag, navigation and removal checks with Mod Manager closed.
5. Exercise a real in-app update. Verify native startup with the old overlay inactive, settings retained, and normal behavior after installing a compatible adapter release.

Modification-package registration targets the installed Windows package across its app profiles. A separate ChatGPT profile alone does not isolate an executable overlay from the everyday app. Only the explicitly permitted text-only diagnostic was attempted against the real package in this investigation.

The Windows mechanism is described in Microsoft's [modification-package overview](https://learn.microsoft.com/en-us/windows/msix/modification-packages) and [VFS explanation](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes). The broader [launch and updater acceptance plan](windows-launch-and-updates.md#acceptance-test-for-a-real-update) still applies.
