# Native Plugins page controls

## Qualified implementation, December 7

The qualified native adapter now owns the surrounding Mod Manager page controls in `manager/native-page.mjs`. It reuses the host's contextual navigation, rows, installed search, sidebar state and router. The dashboard remains an MCP guest and mod lifecycle remains in the separate runtime. No Rail Pins code is involved in this integration.

The adapter suppresses the host floating chat and its restore button only for Mod Manager's exact route and plugin identity. A narrow MessageChannel carries installed-mod labels and navigation between the guest and the native sidebar. Page and mod selections use the host router, so its Back/Forward controls work within the destination's existing history. Mod details and settings are pages, with a return breadcrumb; they are no longer modal dialogs.

Two page-scoped styles remove the empty toolbar inset that the global plugin wrapper otherwise reserves. They exist only while Mod Manager is the active route and are removed on navigation or teardown. They adjust presentation in the existing native surface; sidebar preferences and history still come from the host. The full-window audit compares the resulting heading position with native Plugins.

This uses private host contracts, not a newly available public plugin API. The existing exact package/runtime guard still applies. Module/component contracts are checked before installing hooks, incomplete setup unwinds, and teardown restores original bindings and invalidates cached readers. A sidebar rendering error disables this page integration. The guest retains independent embedded navigation when the adapter is unavailable; diagnostics and removal remain accessible.

These changes were verified in the development profile and installed with 0.17.10 for the next everyday app launch. They do not change the original Start entry, Windows activation mechanism, native binaries, updater or saved mod data. The historical observations below explain why guest CSS alone was insufficient; they are not the status of this implementation. Release-specific verification and pending everyday relaunch acceptance are recorded in [the changelog](../manager/CHANGELOG.md).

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

An absent restore button alone does not count as success: the expanded floating composer may be present instead. Both the button and the host chat surface must be absent. The December 3 baseline had four failures: missing sidebar controls in two states and unwanted floating chat in two states.

The December 3 investigation changed test coverage and requirements only. It did not remove the chat control; both installations were then 0.11.0.
