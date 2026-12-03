# Global plugin pages hide the native sidebar toggle

This is a local reproduction report, prepared for upstream discussion. It has not been submitted to OpenAI. It records a missing host capability required by Mod Manager, not a promise made by the plugin specification.

## Environment and result

Verified on ChatGPT Windows package `26.1123.13983.0` on December 3, 2026. The same missing control was observed on `26.1117.4957.0` on November 24. Both tests used the vendor package with a separate signed-in, headless development profile.

| Page | Native sidebar toggle | Expanded sidebar retained on page |
| --- | --- | --- |
| Built-in Plugins | Present | Yes |
| Mod Manager 0.11.0 global entry | Absent | No |
| Minimal Sidebar control global entry | Absent | No |

Returning Home restores the previous expanded or collapsed preference. The issue is the control and panel being unavailable on the global plugin page, not a saved-preference change.

The minimal fixture contains one MCP tool, one HTML resource and an MCP Apps initialization call. It imports no Mod Manager runtime or mods, has no storage, and supplies no CSS or host-navigation code. Mod Manager remains separately installed in the development profile; the control page does not execute its dashboard. The fixture is temporary and is not included in the distributable manager.

## Steps

With the repository dependencies installed and the existing signed-in development profile available, quit only the development instance and run:

```powershell
node manager/native-test.mjs --sidebar-control --display-modes
```

The harness:

1. Registers the temporary fixture only in the development `CODEX_HOME`.
2. Launches the vendor alias headlessly and verifies the spawned PID before driving its UI.
3. Expands the native sidebar and opens the built-in Plugins page as a control.
4. Opens **Sidebar control** through Explore and records native control visibility.
5. Requests `inline` and then `fullscreen` through the guest's standard `ui/request-display-mode` transport.
6. Repeats navigation from a collapsed sidebar, returns Home and restores the original preference.
7. Quits its test process, removes the temporary plugin and marketplace, verifies their absence and removes the fixture files.

On the tested build, both requests return `{ "mode": "fullscreen" }`; neither restores the sidebar toggle. The two sidebar requirements remain unmet. The harness now also checks the [unwanted floating chat](host-page-controls.md), which reproduces with this minimal fixture. The current comparison has four failures. A completed probe is not a passing compatibility test.

Private results are written outside the repository to `%LOCALAPPDATA%/CodexDesktopMods/Development/diagnostics/sidebar-control.json`. The normal manager comparison is:

```powershell
node manager/native-test.mjs --navigation --display-modes
```

Its report is `navigation.json` in the same directory. The tests neither restart the everyday app nor modify the vendor package or its updater settings. The updater is disabled only for the spawned test process.

## Requested host capability

Allow a global plugin page to retain the native contextual sidebar and its native toggle, following the built-in Plugins page. A documented opt-in layout setting would also meet this need. Separate Back/Forward histories for rail destinations are acceptable.

The current [global-entrypoint schema](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#global-entrypoint) has no sidebar option. The [display-mode contract](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes) assigns fullscreen to entrypoints, and the live mode-request results are consistent with it. Fullscreen does not by itself establish whether the sidebar must disappear; the table above records the observed host behavior.

The manager cannot restore the native panel from its isolated guest through the tested interface. A host change or a separately qualified native adapter is needed. No adapter is currently qualified for original Start launch, no prompts, ordinary-user installation and safe native updates together.
