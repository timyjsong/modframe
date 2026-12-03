# Native navigation acceptance

**Status: sidebar toggle deferred on December 3.** The user accepted proceeding with the platform rollout while the missing native control remains in the [backlog](backlog.md#native-sidebar-toggle). The reproduction and failing assertions remain useful for future host compatibility checks. This is a scope decision, not a sidebar fix.

Mod Manager must preserve ChatGPT's native navigation controls, using the built-in Plugins page as the baseline. On November 24, the user accepted separate Back/Forward history for each rail destination; cross-destination history is not required. The wider sidebar must retain the user's expanded or collapsed state, and its native toggle must remain usable on the manager page. These requirements apply with no mods installed.

## November 23, 2026 investigation

At the time of this investigation, the everyday installation was the 0.8.1 native plugin prototype, whose catalog included Rail Pins. The user confirmed that it appeared in Explore and the rail after restarting Windows and launching the original ChatGPT app. This confirms that launch path for the prototype, not an everyday installation of the separate 0.11.0 platform. The platform replaced it on December 3; a subsequent everyday launch remains to be confirmed.

The same navigation problems reproduce with platform 0.11.0 in the headless development profile on ChatGPT Windows `26.1117.4957.0`. No installed plugin code or everyday app settings were changed during this investigation.

| Transition | Native sidebar toggle | Back | Forward |
| --- | --- | --- | --- |
| Home with sidebar expanded | Present | Disabled in the initial state | Disabled |
| Home to built-in Plugins using its rail button | Present; sidebar remains expanded | Disabled | Disabled |
| Plugins to Mod Manager using Explore | Absent | Disabled | Disabled |
| Collapsed Home to Mod Manager using Explore | Absent | Disabled | Disabled |
| Return to Home | Present again | Depends on Home's own history | Depends on Home's own history |

These observations distinguish two host behaviors:

- **History between rail destinations:** the inspected native rail handler creates or resumes a separate navigation root for each destination. Each root has its own history. The built-in Plugins destination also starts without a Back entry in this test. That does not establish the behavior of Settings, chat-to-chat navigation, or every app configuration. This separate-history behavior meets the clarified requirement.
- **Sidebar on a global plugin page:** ChatGPT mounts this page through its global MCP view and full-width layout. The native sidebar toggle disappears even when it was available on the previous page. Mod Manager's dashboard executes in a separate guest; its code neither hides the host sidebar nor handles the host's Back/Forward buttons.

The [OpenAI extension specification](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes) assigns fullscreen mode to all entrypoints. The global-entrypoint schema exposes no sidebar layout or cross-destination history setting. Declaring an inline preference is not a supported override for this launch surface. Deep links target a plugin page, but do not provide a general host history/sidebar API.

## November 24 follow-up

Read-only inspection of the installed host identifies the sidebar decision before the dashboard renders: its navigation-layout selector classifies the global MCP route as `rail-only`. The shell fixes that panel's width to the rail and suppresses the native toggle. The built-in Plugins route qualifies for a contextual sidebar. This is a route/layout difference in the host, not CSS or sidebar-preference changes in Mod Manager. The inspected public extension schema provides no override. Restoring the control remains unresolved; a dashboard-only button cannot restore the missing host panel through this interface.

The revised headless check completed on the same host version. It reports only the two missing-sidebar failures and confirms that returning Home preserves the previously expanded or collapsed state. Back and Forward remain disabled on both the native Plugins control case and Mod Manager. A first test connection timed out; its cleanup completed before the successful retry. No everyday process or installed plugin files were changed.

## Repeatable check

On December 3, the same two failures reproduced with Mod Manager 0.11.0 on ChatGPT `26.1123.13983.0`. A minimal global plugin also reproduced them, and requesting inline mode returned fullscreen. See the [standalone control-page reproduction](host-sidebar-reproduction.md) for exact scope and cleanup.

With Mod Manager installed in the dedicated development profile and that development app not running:

```powershell
npm run test:native:navigation
```

The harness verifies the spawned app PID before sending test input, opens only a headless development process, and restores that profile's original sidebar preference. It imports or installs no mods. Its report contains control-state booleans and the package version, not chats or identifiers. New private output is written outside the repository to `%LOCALAPPDATA%/CodexDesktopMods/Development/diagnostics/navigation.json`; earlier reports used the ignored `work/platform-native` directory.

The check currently **fails** the sidebar requirement. It records Back/Forward state without requiring cross-destination history, checks the sidebar preference after returning Home, and exercises both toggle directions when the host exposes the control. The command must not be treated as a passing smoke test merely because the dashboard renders.

## Architecture boundary

Keep plugin discovery, the backend, and mod lifecycle independent of any solution to this host UI limitation. A fix needs a host capability that preserves the sidebar, or a separately qualified adapter into the native shell. Main-renderer access has not been qualified for the ordinary, prompt-free launch path. Do not introduce package edits, a custom launcher, duplicated navigation controls, or a development connection as an implicit production fix.

Until a compatible mechanism is demonstrated, the missing sidebar control prevents claiming native sidebar parity. It no longer blocks the initial platform rollout. Upgrading the prototype to 0.11.0 alone does not resolve it. Rail Pins remains parked.
