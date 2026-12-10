# Existing-platform adoption review

Checked December 3, 2026. Decision scope: whether to build Rail Pins on an existing mod platform instead of continuing this manager. This is an evaluation, not an authorization to migrate or install another platform.

## Recommendation

Do not adopt BetterCodex as the Windows foundation under the current requirements. Its catalog and addon format are relevant, but adopting it would require replacing its installation and host integration, carrying forward Rail Pins' native-app discovery, and hardening parts of its lifecycle. That is a maintained Windows port, not simply publishing one plugin to an established compatible platform.

Codex Script Loader is the strongest Windows candidate reviewed if launching through its launcher becomes acceptable. That remains a direct conflict with the original Start-entry requirement. Codex++ 2 has the closest relevant native rail implementation, but its current macOS patching and signing model also conflicts with this project's requirements. None is a verified drop-in replacement.

The recommendation is based on requirements fit and maintenance ownership, not on preserving work already invested here. Our integration still depends on private host contracts, dashboard parity remains incomplete, and a complete vendor update cycle remains an open acceptance check. Keeping this implementation does not establish superior reliability or permanent update compatibility.

## Method and evidence limits

Three targeted Exa searches returned 17 result slots, with duplicates; these are not 17 independently validated projects. Findings below were checked against repository source, catalogs, manifests, tests, release notes and GitHub activity. External installers and application runtimes were not executed. One small, synthetic reproduction of BetterCodex's in-memory patch cleanup algorithm was executed without accessing any app, files or network.

The local comparison used commit `12de1f9ae825453debbc5d7b3acd4ab5da0380ae`. BetterCodex source was reviewed at `fa4a134ef34694f18b5e49a77d8e05a6b0723986`; its community catalog at the current September 6 revision `2167d7dc5208756ef7b278811615173a16808b6c`. Script Loader's current commit was `65b39476af6c945b828280022de1baf15f400b16` (0.6.4). Dates in GitHub evidence are UTC.

## BetterCodex: product overlap versus implementation fit

The project evaluated is [advaitpaliwal/bettercodex](https://github.com/advaitpaliwal/bettercodex), formerly referenced under companion-inc. It is distinct from [Ericwong5021/better-codex](https://github.com/Ericwong5021/better-codex), which is a task-board and agent application. The latter's current Windows instructions also require its launcher; it is not a general replacement for this mod platform.

| Requirement | Verified BetterCodex behavior | Adoption consequence |
| --- | --- | --- |
| Windows and original Start entry | The bundler copies a macOS app using `ditto`, changes its bundle identity, installs a wrapper and ad-hoc signs the sibling app. | No Windows/native Start implementation to adopt. |
| Preserve normal vendor updates | The official app stays untouched by default. The architecture notes instruct rebuilding the sibling from the latest official app after an upgrade. | Protecting the original app's updater is different from automatically updating the app the user runs. |
| Actual native controls | The manager finds sidebar buttons by English labels/classes, copies classes and creates DOM/HTML with token styling. | It does not solve native Plugins-page component/navigation parity. |
| Rail Pins capabilities | `BdApi` exposes styles, storage, logging, patching, lists, toasts and account operations; no rail, chat route, title, working or unread capability. | Rail Pins can use DOM access, but its host adapter remains our responsibility. |
| Hot toggles | Plugins export `start` and `stop`; normal disable invokes cleanup and keeps stored data. | Basic lifecycle maps well, but conflict and partial-start handling need work. |
| Marketplace | Separate catalog, desktop runtime, web UI and API; installs raw GitHub addon files. | Useful distribution structure, not a mature large UI-mod ecosystem. |

Sources: [bundler](https://github.com/advaitpaliwal/bettercodex/blob/fa4a134ef34694f18b5e49a77d8e05a6b0723986/apps/desktop/src/bundler.js), [runtime](https://github.com/advaitpaliwal/bettercodex/blob/fa4a134ef34694f18b5e49a77d8e05a6b0723986/apps/desktop/src/runtimeFiles.js), [update/rebuild notes](https://github.com/advaitpaliwal/bettercodex/blob/fa4a134ef34694f18b5e49a77d8e05a6b0723986/research/bettercodex-runtime-architecture/STATUS.md), [plugin API](https://github.com/advaitpaliwal/bettercodex-plugins/blob/2167d7dc5208756ef7b278811615173a16808b6c/docs/plugin-api.md).

The [community catalog](https://github.com/advaitpaliwal/bettercodex-plugins/blob/2167d7dc5208756ef7b278811615173a16808b6c/catalog.json) contains one UI plugin, Account Switcher, and four coding skills. It contains no Rail Pins or equivalent. Skills are not additional UI mods. The public catalog and targeted searches do not prove no unpublished plugin exists.

### Independent-toggle correctness

BetterCodex's runtime at lines 1616–1639 saves the current function for each patch and restores that saved function unconditionally during cleanup. A synthetic reproduction using that algorithm gave:

| Operation | Observed calls | Required calls |
| --- | --- | --- |
| Enable A, then B, both patching the same method | B, A, host | B, A, host |
| Disable A while B remains enabled | host | B, host |
| Then disable B | A, host | host |

Thus disabling A removes B's active behavior; later disabling B restores A's previously wrapped behavior. This is a source-level reproduction, not an end-to-end BetterCodex app test. It directly matters to the requirement that toggling one mod must not affect another. It does not imply that two plugins touching unrelated methods conflict.

There is another lifecycle gap in the inspected runner: it adds a plugin to the active map only after `await instance.start()` succeeds. If start changes the interface and then throws, the caller logs the failure without calling that instance's stop method. Package installation also writes the downloaded file directly into its final location and enables it; this path does not implement a verified staged replacement with rollback.

These are fixable engineering issues, but adopting the platform transfers that work to us unless upstream addresses it. The [runtime test](https://github.com/advaitpaliwal/bettercodex/blob/fa4a134ef34694f18b5e49a77d8e05a6b0723986/test/runtime.test.js) primarily checks generated syntax and source-string presence. Its latest [CI run passed](https://github.com/advaitpaliwal/bettercodex/actions/runs/34021801859), but that does not cover the demonstrated shared-patch failure or Windows/native-update acceptance.

The latest default-branch commit is September 6, 2026; no GitHub releases were returned. The repo has tests and documented manual macOS smoke checks. These facts support treating it as an early foundation requiring qualification, not declaring it abandoned. Its [MIT license](https://github.com/advaitpaliwal/bettercodex/blob/fa4a134ef34694f18b5e49a77d8e05a6b0723986/LICENSE) permits reuse subject to retaining the license notice.

## Alternatives and existing pinning features

| Platform | Existing feature closest to Rail Pins | What still blocks direct adoption |
| --- | --- | --- |
| [Codex Script Loader](https://github.com/JHees/codex-script-loader) | No equivalent found in reviewed packages/searches. It provides renderer access, settings, local storage, cleanup, installation and verified package replacement. | Its launcher activates the vendor package with a debugging connection. The original Start entry is not that path. Rail-specific native integration still needs to be supplied. |
| [Codex++ 2 better-sidebar](https://github.com/b-nnett/codex-plusplus/tree/main/extensions/better-sidebar) | Real rail icons for projects and the user's dot destination, native tooltips, selection and menus. Chat pinning creates a native Pinned section within a project. | Individual chat icons in a bottom rail section with drag-on/drag-off are not the feature implemented. Platform requires macOS, local Developer ID signing and application patching; updater handoff includes repatching. |
| [Explodex Project Pins](https://github.com/dan-dr/explodex/tree/main/plugins/project-pins) | Pins individual threads within their project group in the wider sidebar. | Different placement/interaction; macOS launcher and debugging connection, not Windows original Start. |

Script Loader's [package contract](https://github.com/JHees/codex-script-loader/blob/65b39476af6c945b828280022de1baf15f400b16/docs/PLUGIN_SPEC.md) offers a useful lifecycle boundary and transactional replacements. Its [0.6.4 release](https://github.com/JHees/codex-script-loader/releases/tag/v0.6.4) can request an app close/relaunch when the managed endpoint fails to return after an update, or when taking over an unmanaged app. It explicitly says recovery was tested without triggering a real Store update in an active chat. The README and release are evidence of the intended behavior, not an independent live acceptance test here.

Codex++'s [better-sidebar README](https://github.com/b-nnett/codex-plusplus/blob/13d0c2421cc4258565710910ca8dfe60344c027e/extensions/better-sidebar/README.md) and source are especially relevant to native rail integration. Its [current platform README](https://github.com/b-nnett/codex-plusplus/blob/13d0c2421cc4258565710910ca8dfe60344c027e/README.md) clearly distinguishes the macOS 2.0 implementation from legacy 1.x. Do not combine old Windows support with current 2.0 features.

## What porting Rail Pins would actually involve

The current Rail Pins entry accepts storage, settings, an abort signal and an app adapter; its bundle includes chat identity/navigation, drag behavior and native status discovery. This is already a reusable boundary, although some host knowledge still lives inside the mod.

1. **Plugin wrapper: limited work.** Map another platform's start/stop to activation, an `AbortController` and cleanup; map persistent storage/settings; package the existing renderer bundle. This is feasible in principle for BetterCodex or Script Loader, not yet tested there.
2. **Native behavior: retained maintenance.** Keep and qualify rail anchors, chat identity and remote-host routing, title/activity/unread subscriptions, native style/component discovery, and drag cancellation. Neither candidate supplies these Rail Pins contracts.
3. **Native Windows loading: substantial platform work for BetterCodex.** Replace its macOS bundler/main/preload bootstrap and integrate package operations with our activation mechanism. Keeping our loader while using its renderer/catalog means maintaining a Windows backend and compatibility fork.
4. **Product/quality work: still necessary.** Preserve only Mod Manager in Explore, finish Plugins-page parity, verify independent toggles and failed activation cleanup, qualify installs/uninstalls, and test a real vendor update. A framework switch does not remove these acceptance requirements.

If the aim becomes publishing a Rail Pins plugin for an existing Windows audience, Script Loader is the most plausible additional target reviewed. That can be a separate distribution adapter without replacing the everyday installation. It should only be pursued if that distribution goal is requested; adding another compatibility target now would increase maintenance rather than simplify this milestone.

No external code was added to the product, no framework was installed, and no app restart is required for this research.
