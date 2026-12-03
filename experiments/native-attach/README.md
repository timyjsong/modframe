# Native attachment experiment

This candidate is restricted to the signed-in, headless development profile. Ordinary builds omit its native binaries. It has not been enabled in the everyday installation.

The native plugin can start a short-lived attachment helper, but plugin discovery is cached and does not reliably run on every launch. The activation test instead registers a temporary, ordinary-user Windows task for AppModel-Runtime event 201, filtered to ChatGPT's application ID and executable name. Windows passes the new process ID to a hidden helper. There is no Mod Manager watcher waiting while ChatGPT is closed. The task is removed in the test's cleanup; the everyday installation has no activation registration.

The helper validates the process's package identity, development-profile arguments, session and runtime hash using native APIs. It installs a `WH_GETMESSAGE` hook on the app's main thread. A registered message runs the bootstrap; the helper then removes the hook and exits. It does not install a global input hook, change app files, register a Windows service, or enable a debugging port. Dashboard backends reuse the authenticated app runtime. When needed, the same native helper resolves their owning app through process ancestry; launch-time PowerShell is no longer required.

The development-profile command-line guard reads process metadata through `NtQueryInformationProcess` and `ReadProcessMemory`. Microsoft documents that the former can change; an unsupported layout fails validation. This additional Windows dependency is distinct from the already version-specific V8 integration.

The DLL resolves the current Node context using the exact V8 headers for the qualified host. It schedules a bootstrap through the app's existing JavaScript runtime. The bootstrap uses the app's Electron-compatible `webContents.executeJavaScript` mechanism. Native code is version-dependent: this is not a supported ChatGPT extension contract or a guarantee against native crashes.

The bootstrap starts one hidden, app-scoped Node process that owns the mod runtime and workers. Dashboard MCP backends are clients of that runtime. This distinction matters because ChatGPT can replace a discovery backend with a page backend. Disconnecting a dashboard client must not disable installed mods. Quitting ChatGPT ends the native connection and stops the runtime. Stale descriptors from forced shutdowns are rejected by connecting to their authenticated pipe and validating the owning app PID; process existence alone does not establish ownership.

UI mods declare `app.ui`. Their worker mounts a bundled renderer through an authenticated local named pipe. Each connection owns one mod's renderer lifetime; losing the worker connection removes that renderer. The app receives no public network listener. Renderer state is saved separately as `data/<mod-id>.ui.json`, coalesced at 250 ms and flushed during orderly deactivation. An abrupt process kill can lose an unflushed change. Disabling or uninstalling a mod retains its saved data.

Worker fault isolation does not sandbox trusted mod code. Renderer code runs inside the app document and can block that document if it loops forever. The adapter catches ordinary activation errors, rejects unknown host binaries before loading native code, and leaves the plugin dashboard available without `app.ui` when attachment fails. These defenses do not make arbitrary renderer code safe.

## Qualified build inputs

- Windows x64 ChatGPT package: `26.1123.13983.0`.
- `chrome.dll` SHA-256: `57e6afa882db9f4a5389fdb3b1ddc4b74b71b3b849e0a0c1ad23149dcacfb30d`.
- V8 headers: [15.8.62.31](https://chromium.googlesource.com/v8/v8/+archive/refs/tags/15.8.62.31/include.tar.gz).
- Header archive SHA-256: `7224445e0b8684bc2b05e722f28c7d41ed2ff135b3670ed340b9e6a580430d66`.
- Microsoft C++ build tools and Windows SDK. Header sources retain V8's BSD license; a public binary distribution must include the corresponding notice.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File experiments/native-attach/Build.ps1 -HeadersArchive C:\path\to\v8-include.tar.gz
node manager/build.mjs --native-dev
node scripts/build-rail-mod.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File manager/install-dev.ps1
node manager/native-test.mjs --rail
powershell -NoProfile -ExecutionPolicy Bypass -File experiments/native-attach/Test-Activation.ps1 -WithoutPlugin
```

The installer saves a verified code snapshot and preserves mod data. Test interactions use only the owned headless process. The interaction driver uses CDP for observations and synthetic input; attachment does not use it. A separate no-debugging startup check is required before calling a release qualified. Do not describe a headless package-alias test as a click on the everyday Start entry.

The Windows hook is described in [SetWindowsHookExW](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowshookexw). Its thread-specific form is distinct from a desktop-wide keyboard or mouse hook.

Version 0.14.5 passed two sequential packaged-alias launches with the development plugin backend disabled, no debugging arguments, no visit to Mod Manager, successful event-helper completion and Rail Pins mounted. This isolates the Windows event as the activation source. The temporary task was removed and the plugin setting restored. Version 0.14.4 also passed live installation, drag-to-pin, two native navigations, collapsed-sidebar access, disable/re-enable with saved pins, drag-away and preservation of an unrelated mod. Its interaction driver uses debugging only for the test, not attachment. Ordinary-user task registration required no UAC. Earlier PowerShell-based target resolution stalled intermittently and has been removed from both attachment paths. A real Start-entry click, production task installation/removal, supported-version updates and an actual native updater cycle remain release checks.
