# Native navigation acceptance

Mod Manager must preserve ChatGPT's native navigation controls. Opening its page should allow Back to return to the previous native page and Forward to return to Mod Manager. The wider sidebar must retain the user's expanded or collapsed state, and its native toggle must remain usable on the manager page. These requirements apply with no mods installed.

## November 23, 2026 investigation

The everyday installation is still the 0.8.1 native plugin prototype, whose catalog includes Rail Pins. The user confirmed that it appeared in Explore and the rail after restarting Windows and launching the original ChatGPT app. This confirms that launch path for the prototype, not an everyday installation of the separate 0.11.0 platform.

The same navigation problems reproduce with platform 0.11.0 in the headless development profile on ChatGPT Windows `26.1117.4957.0`. No installed plugin code or everyday app settings were changed during this investigation.

| Transition | Native sidebar toggle | Back | Forward |
| --- | --- | --- | --- |
| Home with sidebar expanded | Present | Disabled in the initial state | Disabled |
| Home to built-in Plugins using its rail button | Present; sidebar remains expanded | Disabled | Disabled |
| Plugins to Mod Manager using Explore | Absent | Disabled | Disabled |
| Collapsed Home to Mod Manager using Explore | Absent | Disabled | Disabled |
| Return to Home | Present again | Depends on Home's own history | Depends on Home's own history |

These observations distinguish two host behaviors:

- **History between rail destinations:** the inspected native rail handler creates or resumes a separate navigation root for each destination. Each root has its own history. The built-in Plugins destination also starts without a Back entry in this test. That does not establish the behavior of Settings, chat-to-chat navigation, or every app configuration. The requested cross-destination history remains an unmet requirement.
- **Sidebar on a global plugin page:** ChatGPT mounts this page through its global MCP view and full-width layout. The native sidebar toggle disappears even when it was available on the previous page. Mod Manager's dashboard executes in a separate guest; its code neither hides the host sidebar nor handles the host's Back/Forward buttons.

The [OpenAI extension specification](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes) assigns fullscreen mode to all entrypoints. The global-entrypoint schema exposes no sidebar layout or cross-destination history setting. Declaring an inline preference is not a supported override for this launch surface. Deep links target a plugin page, but do not provide a general host history/sidebar API.

## Repeatable check

With Mod Manager installed in the dedicated development profile and that development app not running:

```powershell
npm run test:native:navigation
```

The harness verifies the spawned app PID before sending test input, opens only a headless development process, and restores that profile's original sidebar preference. It imports or installs no mods. Its report contains control-state booleans and the package version, not chats or identifiers. Private output is written to `work/platform-native/navigation.json`.

The check currently **fails** the requirements above. Forward after Back is explicitly untested when Back cannot be used. The command must not be treated as a passing smoke test merely because the dashboard renders.

## Architecture boundary

Keep plugin discovery, the backend, and mod lifecycle independent of any solution to these host UI limitations. A fix needs a host capability that preserves the sidebar and integrates with navigation, or a separately qualified adapter into the native shell. Main-renderer access has not been qualified for the ordinary, prompt-free launch path. Do not introduce package edits, a custom launcher, duplicated navigation controls, or a development connection as an implicit production fix.

Until a compatible mechanism is demonstrated, these issues block claiming native navigation parity. Upgrading the prototype to 0.11.0 alone does not resolve them. Rail Pins remains parked, and no runtime release is made for this investigation.
