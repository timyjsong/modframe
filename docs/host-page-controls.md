# Native Plugins page controls

## Required behavior

Mod Manager uses the built-in Plugins page as its reference for the surrounding native controls, not merely its card layout. Its Library, Installed, settings and diagnostics pages must have no floating chat button or composer. The native sidebar and toggle remain the intended behavior; the user previously deferred that specific missing control. The floating chat has not been deferred.

## December 3 observation

The user confirmed the 0.11.0 dashboard after a normal ChatGPT restart, then reported the extra chat button. The signed-in headless development profile reproduced the difference on package `26.1123.13983.0`: native Plugins has no floating chat surface, while Mod Manager has one when opened from either expanded or collapsed Home. No text was entered or submitted during testing.

The dashboard HTML and script contain no chat composer. ChatGPT creates the floating chat in its main renderer, outside the isolated plugin guest. Changing dashboard CSS cannot change that surrounding control.

The minimal Sidebar control fixture also reproduces the same four failures. It supplies one global MCP entry and a static HTML page without Mod Manager runtime or mods. Its first launch timed out during plugin initialization; cleanup completed and a second run reached the comparison. Both runs removed the temporary fixture afterward.

Read-only inspection of the current host found a separate chat-suppression decision based on host dynamic configuration that lists app or MCP-server identities. The global plugin wrapper consults it before rendering the floating chat. This is evidence that the host can suppress chat; it is not a plugin-provided setting. No plugin metadata or supported request was found that lets Mod Manager change that decision. No application integration for a persistent local dynamic-config override was found in the inspected build.

The current [OpenAI global-entrypoint schema](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#global-entrypoint) defines the entry type without a chat or sidebar setting. Resource display modes likewise do not provide a chat-suppression control. A host-supported option or a separately qualified integration into the native shell is still needed. Such an integration must work with ordinary Start launch, no recurring prompt, no administrator requirement, and the native updater.

## Acceptance check

`npm run test:native:navigation` now checks floating-chat surfaces and restore buttons in addition to sidebar state and history. It compares the native Plugins page with Mod Manager from both sidebar states, then returns Home and restores the original sidebar preference. Reports contain booleans, not chat text, and remain outside the repository.

An absent restore button alone does not count as success: the expanded floating composer may be present instead. Both the button and the host chat surface must be absent. The current manager check has four failures: missing sidebar controls in two states and unwanted floating chat in two states.

This investigation changes test coverage and requirements only. It does not remove the chat control, modify the installed runtime, or claim Plugins-page parity. Production and development remain on 0.11.0.
