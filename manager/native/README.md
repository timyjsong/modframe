# Native attachment

The native build adds a version-qualified adapter to Mod Manager. Installation writes a profile-specific activation policy and registers one ordinary-user event task. Plugin-only builds omit the adapter. The installer never attaches to app processes that were open before installation.

The native plugin can start a short-lived attachment helper, but cached discovery does not reliably run on every launch. The installed Windows task consumes AppModel-Runtime event 201, filtered to ChatGPT's application ID and executable name. Windows passes the process ID to a hidden helper. No Mod Manager watcher waits while ChatGPT is closed. Uninstall removes the task before deleting code or data. See [installation and removal](../../docs/windows-installation.md).

The helper validates the process's package identity, development-profile arguments, session and runtime hash using native APIs. It installs a `WH_GETMESSAGE` hook on the app's main thread. A registered message runs the bootstrap; the helper then removes the hook and exits. It does not install a global input hook, change app files, register a Windows service, or enable a debugging port. Dashboard backends reuse the authenticated app runtime. When needed, the same native helper resolves their owning app through process ancestry; launch-time PowerShell is no longer required.

The development-profile command-line guard reads process metadata through `NtQueryInformationProcess` and `ReadProcessMemory`. Microsoft documents that the former can change; an unsupported layout fails validation. This additional Windows dependency is distinct from the already version-specific V8 integration.

The DLL resolves the current Node context using the exact V8 headers for the qualified host. It schedules a bootstrap through the app's existing JavaScript runtime. The bootstrap uses the app's Electron-compatible `webContents.executeJavaScript` mechanism. Native code is version-dependent: this is not a supported ChatGPT extension contract or a guarantee against native crashes.

The bootstrap starts one hidden, app-scoped Node process that owns the mod runtime and workers. Dashboard MCP backends are clients of that runtime. This distinction matters because ChatGPT can replace a discovery backend with a page backend. Disconnecting a dashboard client must not disable installed mods. Quitting ChatGPT ends the native connection and stops the runtime. Stale descriptors from forced shutdowns are rejected by connecting to their authenticated pipe and validating the owning app PID; process existence alone does not establish ownership.

UI mods declare `app.ui`. Their worker mounts a bundled renderer through an authenticated local named pipe. Each connection owns one mod's renderer lifetime; losing the worker connection removes that renderer. The app receives no public network listener. Renderer state is saved separately as `data/<mod-id>.ui.json`, coalesced at 250 ms and flushed during orderly deactivation. An abrupt process kill can lose an unflushed change. Disabling or uninstalling a mod retains its saved data.

Worker fault isolation does not sandbox trusted mod code. Renderer code runs inside the app document and can block that document if it loops forever. The adapter catches ordinary activation errors, rejects unknown host binaries before loading native code, and leaves the plugin dashboard available without `app.ui` when attachment fails. These defenses do not make arbitrary renderer code safe.

## Qualified build inputs

- Windows x64 ChatGPT package: `26.1201.5006.0`.
- `chrome.dll` SHA-256: `32b005641307e1feaf17056862d4bf0473694e5facf40b21f98c1d62e6d1e3f2`.
- V8 headers: [15.8.62.84](https://chromium.googlesource.com/v8/v8/+archive/refs/tags/15.8.62.84/include.tar.gz).
- Header archive SHA-256: `edac56b3ae2973d3a074eff53c173eb0f03be0396ba3c0029b6c43309653fbe4`.
- Microsoft C++ build tools and Windows SDK. The native package includes V8's license in `THIRD-PARTY-NOTICES.txt`; see the qualified version's [LICENSE](https://github.com/v8/v8/blob/15.8.62.84/LICENSE).

`qualified-build.json` is the build recipe. Build.ps1 validates its runtime and header hashes and generates the C++ constants; packaging rejects adapters built from a different recipe. Doctor reads the installed recipe rather than assuming the current source checkout describes the installed adapter. Changing a recipe still requires rebuilding and qualifying the actual app in the development profile; it is not an automatic compatibility bypass.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File manager/native/Build.ps1 -HeadersArchive C:\path\to\v8-include.tar.gz
node manager/build.mjs --native
node scripts/build-rail-mod.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File manager/install-dev.ps1
node manager/native-test.mjs --rail
powershell -NoProfile -ExecutionPolicy Bypass -File manager/native/Verify-Activation.ps1 -WithoutPlugin
```

The installer saves a verified code snapshot and preserves mod data. Test interactions use only the owned headless process. The interaction driver uses CDP for observations and synthetic input; attachment does not use it. A separate no-debugging startup check is required before calling a release qualified. Do not describe a headless package-alias test as a click on the everyday Start entry.

The Windows hook is described in [SetWindowsHookExW](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowshookexw). Its thread-specific form is distinct from a desktop-wide keyboard or mouse hook.

Version 0.15.1 passed two sequential packaged-alias launches with the development plugin backend disabled, no debugging arguments, no visit to Mod Manager, successful event-helper completion and Rail Pins mounted. This isolates the Windows event as the activation source. The plugin setting was restored. Live installation, drag-to-pin, two native navigations, collapsed-sidebar access, disable/re-enable with saved pins, drag-away and preservation of an unrelated mod passed. The interaction driver uses debugging only for the test. Installation, code restore and complete removal use the same registration functions; removal with native Rail Pins active and the following absence of the Explore entry passed. Version 0.15.2 passed another cold launch after its receipt-write fix. Ordinary-user task registration required no UAC. A real everyday Start-entry restart and an actual vendor update remain acceptance checks.
