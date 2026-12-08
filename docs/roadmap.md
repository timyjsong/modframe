# Mod Manager roadmap

Working priorities, December 7, 2026. These are ordered proposals, not a promise to ship every idea. Finish and verify a useful slice before moving to the next area. Keep the name **Mod Manager** until publication planning.

## Starting point

The user confirmed 0.15.10 works after the ChatGPT update. Native Start launch, independent mod lifecycle, the local Library, removal and Rail Pins are implemented. The update also demonstrated the intended compatibility boundary: the old adapter stopped loading while ChatGPT remained usable and mod data survived. Compatibility repair still required development work. Plugins-page parity and the full Rail Pins acceptance matrix are incomplete.

## Order of work

| Order | Area and ideas                                                                                                                                                                                                                                                           | Why this order                                                                                                                           | Completion evidence                                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | **Explain failures and recovery.** Show native connection state, the tested app build, affected mods and an appropriate next action. Distinguish an unavailable connection from a disabled mod. Handle stale status honestly.                                            | Users should understand the next compatibility failure without collecting logs. This is also input for later updates and Doctor.         | A failed adapter leaves the dashboard usable; background mods keep working; affected mods retain their settings; refresh and failure states are tested.                                                  |
| 2     | **Finish the native page experience.** Remove the host floating chat, revisit the native sidebar toggle, use full mod-detail pages and breadcrumbs like Plugins, finish keyboard/focus and scaling checks.                                                               | These are existing user-facing gaps, including an undeferred chat-control requirement.                                                   | Compare full native Plugins and Mod Manager windows in both sidebar states. Qualify any shell changes separately; guest-only styling is not evidence of shell parity.                                    |
| 3     | **Complete Rail Pins acceptance.** Exercise local Codex, remote Codex and ChatGPT chats; reorder, rename, selected state, working/unread indicators and reconnect behavior. Consider keyboard pin/unpin as an accessibility improvement.                                 | Make the flagship mod dependable before adding more mods. Do not treat prototype checks as acceptance of the current platform.           | Repeatable per-chat-type checks, preserved pins across toggles/restarts, and native launch acceptance. Never submit real messages just to produce test activity.                                         |
| 4     | **Make installs and updates understandable.** Import a local mod from the dashboard, show author/source/version/release notes, distinguish manager updates from mod updates, and provide code rollback with data retained. Add artwork metadata if the listing needs it. | Removes command-line setup for ordinary mod users and enables repeatable recovery.                                                       | Validated packages install without a build step; a failed update retains the prior package; another mod remains running. Document the distribution and trust decision before adding remote installation. |
| 5     | **Codex-assisted Doctor.** Diagnose starts a visible repair chat with sanitized context and the correct source. Prefer an existing compatible release; otherwise reproduce, patch and test in isolation. Show missing prerequisites and keep a verified checkpoint.      | Depends on reliable diagnostics, recovery and source/version identity. A chat button alone would not provide a reliable repair workflow. | Handoff works with the native adapter unavailable, repair is verified, data is retained, and required restart is explicit. Contributing a fix is a separate reviewed, opt-in PR action.                  |
| 6     | **Support mod authors, then community discovery.** Document the API, ship an example and package validator, add compatibility metadata and a curated catalog; later consider submissions, search/categories and update channels.                                         | A hosted marketplace needs a trustworthy install/update contract and a real author workflow first.                                       | A third-party mod can be packaged, tested, installed, disabled and removed without changing core. Remote code provenance and trust are designed before public submissions.                               |

## First implementation slice

Add a structured native-integration health result to existing dashboard responses. Display an actionable notice only when an enabled installed mod needs the unavailable integration. Diagnostics includes the tested ChatGPT build and clear recovery guidance. Disabled mods and plugin-only installations are not presented as broken. Failed refreshes cannot continue claiming that status is current.

This slice does not add an updater, AI chat launch, background watcher or automatic repair. It does not change native attachment, native compatibility guards, mod storage or launch registration. It was initially verified in the development profile; the 0.17.10 rollout below includes it.

**Implemented in development 0.16.0:** all 25 platform checks and the installed native dashboard audit passed. The native check confirms connected status; synthetic failure cases cover incompatible builds, profile/restart conditions, timeouts and unavailable connections. This completes the first slice, not the entire recovery/update area. See the [release record](../manager/CHANGELOG.md) for the verified rollback checkpoint.

## Native page experience

Development 0.17.8 implemented item 2's native controls and navigation: the actual contextual sidebar, installed search, preserved expand/collapse preferences, no floating chat, full mod-detail/settings pages, breadcrumbs and native Back/Forward. The dashboard keeps its embedded navigation as a fallback. Private host knowledge is confined to the qualified page adapter; this does not change the public mod API or Rail Pins behavior. That build exposed an intermittent mod cold-start timeout, resolved in the rollout update below. The [release record](../manager/CHANGELOG.md) tracks validation and deployment.

**Rollout update:** 0.17.10 fixes the reproduced worker-startup timeout, passes all 34 platform checks and four consecutive no-debugging cold launches, and revalidates the page and Rail Pins interactions. The user confirmed the dashboard, native sidebar toggle and Back/Forward in everyday use on December 8. The subsequent restart also loaded Rail Pins 0.1.3 successfully. Minor dashboard preferences remain deferred.

## Rail Pins reliability pass

Rail Pins 0.1.6 adds current ChatGPT row support and repairs unread/title discovery after host contract changes. Native interaction coverage now includes local Codex, remote Codex and ChatGPT chats, with synthetic state-transition coverage that never starts model turns. The [acceptance record](rail-pins-acceptance.md) separates native results from synthetic checks and records the remaining forced-disconnect and cross-device rename cases. This release changes the mod and its tests, not the manager's public API, launch path or updater. Do not mark those remaining cases complete based on successful route selection alone.

## Additional ideas to revisit

- Per-mod reset/export/import of settings and data, with a clear distinction from code rollback.
- A recovery mode that temporarily suspends selected mods without deleting their preferences; it must not promise to contain arbitrary trusted renderer code after it has already executed.
- Version and repair history, including which app build each release was tested against.
- A second useful mod to validate the public author experience. Choose its purpose after core gaps are closed; do not grow another one-off platform path.
- Optional update notifications and compatibility checks, without introducing an always-running watcher or changing ChatGPT's own updater.

Account sync, ratings, paid mods and automatic public PR submission are not current commitments. Existing local data remains local. Initial release scope should be decided from the acceptance evidence, not from the length of this idea list.

## Ownership rules

ChatGPT owns launch, updates, navigation and chats. Mod Manager owns package lifecycle, settings, health and recovery coordination. The small qualified adapter owns private host integration. Rail Pins owns pin behavior and saved pins. Doctor orchestrates the same tested build/install paths rather than adding a parallel installer. Revisit these boundaries at each milestone; do not introduce a generic extension point before a concrete use needs it.
