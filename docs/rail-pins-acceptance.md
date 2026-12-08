# Rail Pins acceptance

Tested host: Windows ChatGPT `26.1201.5006.0`, Mod Manager `0.17.10`. Rail Pins `0.1.6` repairs three changed native contracts: ChatGPT sidebar row identification, unread family discovery and title catalog subscriptions. No launcher, updater, native adapter or saved-pin format changes are involved.

## Repeatable checks

Run `npm run test:rail-prototype` for synthetic identity, navigation, lifecycle, status and browser checks. Fixtures contain invented metadata and do not import captured vendor modules. The current unread regression fails against the previous implementation; both old and current catalog shapes are covered.

Run `node scripts/build-rail-mod.mjs`, then `npm run test:native:rail-acceptance` in the configured Windows development environment. This extends the existing installed-mod suite. It requires the development activation registration, a signed-in test profile with an empty mod pin list, and existing remote Codex and ChatGPT chats. It creates and archives its own local fixture without starting a model turn. Only that fixture is renamed. Existing account chats are navigation samples; they are not renamed, archived or sent messages. Opening a chat can mark it read through the app's normal behavior.

The harness verifies the exact development process before Playwright interactions. It uses the installed native adapter, not the prototype renderer injector. Packaged native-launch checks run separately with `node manager/native-test.mjs --startup-only --observe-startup --require-activation`, without debugging or plugin initialization. Those checks use the vendor package alias; they do not automate clicking the Windows Start menu.

## Evidence and limits

| Behavior | Evidence |
| --- | --- |
| Local Codex, remote Codex and ChatGPT drag-to-pin | Passed against the current native sidebar, including ChatGPT's newer row shape. |
| Home routing and selected state | All three chat types select Home. Plugins opens on the first click after a pin. The local suite also checks Space, Mod Manager, collapsed sidebar and native Back/Forward. |
| Native interaction details | Native tooltip text and cursor match; pointer reordering, drag-away removal and preservation of existing native rail controls pass. |
| Renaming | Native inline rename updates the owned local fixture's pin. Synthetic checks cover host-specific titles, ChatGPT row updates, old/current catalogs, title-only notifications and ambiguous metadata. Remote and ChatGPT account chats are not renamed by the harness. |
| Working and unread state | Current app discovery resolves both unread sources, both activity sources and waiting-for-input/approval. The app's own LoadingIndicator renders at 16px with its native SVG sizing opt-out. Synthetic subscriptions test working/completed/read transitions, host identity, waiting precedence and cleanup without mounted sidebar rows. Real model turns are not submitted to produce test activity. |
| Mod independence | Disable/re-enable retains pins. The independent activation counter stays running and its data remains unchanged during Rail Pins lifecycle checks. |
| Restart persistence | A nonempty synthetic pin list survived a packaged-alias process restart byte-for-byte, with no debugging and without opening Mod Manager. The test removed only its fixture pin afterward. |
| Reconnect | Native process restart and automatic mod attachment pass. Forced SSH disconnect/reconnect and network loss are not qualified: the current development account shares remote connections with everyday use. |

The acceptance matrix is broader than the previous local-only check, but is not a claim that every remote failure mode or cross-device rename has been exercised. Missing native metadata retains the saved title; it must not replace a pin with a guessed chat or host. Future host releases still require compatibility verification.

## Architecture

ChatGPT owns chat identity, routes, metadata and status. Rail Pins discovers and subscribes to those native definitions, and retains only pin identity, order and last-known titles. Mod Manager still owns package lifecycle and storage. There is no new generic platform capability for these fixes. Native compiled module identifiers and export names are not embedded in production discovery code.

Private runtime captures, installation receipts and rollback checkpoints stay outside the repository. The [release record](../mods/rail-pins/CHANGELOG.md) identifies the deployed package and restore checkpoint.
