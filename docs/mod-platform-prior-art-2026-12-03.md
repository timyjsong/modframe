# Desktop mod-platform prior art

Research checked on December 3, 2026. Scope: platforms that install and manage independent UI mods inside the vendor Codex/ChatGPT desktop application, with marketplace systems and Claude's official mod architecture as adjacent references. Discovery covered 36 search results across Codex frameworks, ChatGPT desktop customization and Claude mods; repositories, current source files and GitHub activity were then checked directly. Search results are not 36 unique or validated projects.

This is a documentation and source review. None of these projects was installed or tested locally. Release dates and commit dates below are UTC. A recent repository `updated_at` value was not treated as evidence of recent development.

## Closest projects

| Project | What overlaps | Main difference from this platform's requirements | Observed development activity |
| --- | --- | --- | --- |
| [Codex Script Loader](https://github.com/JHees/codex-script-loader) | Windows renderer packages, individual toggles, settings, cleanup, local/GitHub installation, verified package replacement and diagnostics | Users launch through Loader, which starts the vendor package with CDP. Its update recovery can request a normal app close and relaunch. It does not establish untouched Start-entry loading. | [0.6.4 released November 24](https://github.com/JHees/codex-script-loader/releases/tag/v0.6.4); default-branch commit November 24. |
| [Codex++ 2](https://github.com/b-nnett/codex-plusplus) | In-app extension management, native Settings components and navigation, per-extension lifecycle, safe mode and repair | Current implementation is macOS, requires local Developer ID signing, and patches the application. It participates in updater handoff and repatching. Remote catalog remains future work. | [2.0.0 released October 14](https://github.com/b-nnett/codex-plusplus/releases/tag/v2.0.0); [default-branch commit October 15](https://github.com/b-nnett/codex-plusplus/commit/13d0c2421cc4258565710910ca8dfe60344c027e). |
| [BetterCodex](https://github.com/advaitpaliwal/bettercodex) | Independent plugins/themes, in-app installed management, hosted catalog and submission service | Installs a sibling macOS BetterCodex application. Keeping the vendor application unchanged does not make the sibling application the original launch path. | [Default-branch commit September 6](https://github.com/advaitpaliwal/bettercodex/commit/fa4a134ef34694f18b5e49a77d8e05a6b0723986); no GitHub releases returned. |
| [Explodex](https://github.com/dan-dr/explodex) | SDK, named UI mount locations, styled controls, plugin settings/toggles, bundled mods and authoring skill | macOS launcher plus CDP. Windows is a feasibility investigation, not supported production behavior. | [Latest default-branch commit June 29](https://github.com/dan-dr/explodex/commit/ab0aeab4299bf1dc8da94ebd9abe77a0f8c771ac); no GitHub releases returned. A later repository push timestamp does not establish a newer main implementation. |
| [ChatGPT Codex Tools](https://github.com/hereww/codextools) | Windows/macOS script marketplace, individual switches, diagnostics and repair | Broader external configuration/provider manager with its own launch entry and CDP bridge. | [1.2.10 released September 25](https://github.com/hereww/codextools/releases/tag/v1.2.10). |

The general mod-manager idea already exists. Among these candidates, no documented implementation was found satisfying the full combination of Windows, original Start launch, no administrator requirement, no persistent launch watcher, untouched vendor files/updater flow, and native in-app management. This is a finding about the reviewed candidates, not proof that no other project exists.

## Native UI: the most relevant architectural evidence

Codex++ 2 is materially different from its older Windows/macOS tweak system. Older search results describe a managed Windows copy and custom shortcuts; the current main branch is the macOS rewrite. Do not combine their capabilities into one product claim.

Its [Settings adapter source](https://github.com/b-nnett/codex-plusplus/blob/main/Sources/CodexPPCore/Resources/settings-adapter.js) parses the vendor JavaScript, resolves component exports by their shapes and relationships, and binds to the host's page, title, section, card, row, button and toggle components. It also registers navigation and search entries. Its `one` matcher rejects missing or ambiguous matches. This is stronger evidence than merely claiming native-looking CSS.

The useful lesson is to centralize native component discovery and navigation in a version-qualified host adapter. Individual mods should consume a small capability interface. This does not make the discovery an official or permanent API, and does not imply its disk-patching installation approach should be adopted here.

The [update design](https://github.com/b-nnett/codex-plusplus/blob/main/docs/automatic-update-repatch.md) preserves much of Sparkle's installation work but changes relaunch handoff, uses a modified peer-authentication arrangement, and repatches before opening the replacement. The authors report real updater rehearsals; those were not independently repeated. This does not meet an untouched updater-flow requirement.

## Windows lifecycle and package management

Codex Script Loader's [package specification](https://github.com/JHees/codex-script-loader/blob/main/docs/PLUGIN_SPEC.md) separates package metadata, capability declarations, saved state and settings registration. Reload follows one stop/fresh-source/start path; cleanup must remove handlers, observers, timers and UI, including after partial activation. Its installation/update design preserves existing installations until a verified candidate is ready and rolls back failed replacements.

Its [settings host source](https://github.com/JHees/codex-script-loader/blob/main/src/settings-host.mjs) contains DOM discovery and copied native-style classes; it is not equivalent to Codex++ 2's component integration. This distinction matters when evaluating native appearance claims.

Version [0.6.4's release notes](https://github.com/JHees/codex-script-loader/releases/tag/v0.6.4) explicitly say update recovery was tested without triggering a real Store update in an active chat. It can request an app close when the managed endpoint fails to return. Treat its update support as bounded evidence, not an invisible-launch solution or a guarantee across host updates.

## Marketplace design

BetterCodex separates desktop runtime, web catalog, API and shared validation. Its [public marketplace](https://bettercodex-web.companion-inc.workers.dev) was readable during research. The [API implementation](https://github.com/advaitpaliwal/bettercodex/blob/main/apps/api/worker.mjs) reads a separate community catalog and turns submission requests into GitHub issues. This is a useful small-platform model: discovery can be remote while installation, enabled state and runtime remain local. A reachable catalog does not establish ecosystem size or installation reliability.

For the current project, a GitHub-backed catalog can remain separate from the runtime and grow later. There is no need to build a general upload service before the local package contract is stable.

## Claude and mature adjacent systems

[Claude's official Mods documentation](https://code.claude.com/docs/en/plugins/mods/overview) describes in-process function hooks, UI rendering, commands and plugin-based distribution across the terminal and supported Code surfaces. This is a vendor-provided extension contract, not evidence of arbitrary modification of every desktop navigation surface. Its stronger support boundary is a substantial difference from an unofficial renderer adapter.

[Plagemes' mod-store](https://github.com/Plagemes/claude-mods/tree/main/mods/mod-store) adds a searchable catalog, installed/update views, cached browsing and queued installation. It delegates package operations to Claude's plugin machinery. That separation closely matches the desired manager-versus-mod distinction.

[Vencord](https://github.com/Vencord/Vencord) is useful broader precedent for a client-mod platform with many independently selectable plugins. It is not a Codex implementation or a transferable compatibility guarantee.

## Recommendation

Study Codex++'s component/navigation adapter before adding more dashboard imitation, Script Loader's lifecycle and transactional package contract before expanding third-party mods, and BetterCodex's catalog separation before marketplace work. Keep launch integration, the host capability adapter, package lifecycle and catalog distribution separate.

Do not switch installation mechanisms merely because another framework exists: the reviewed launch/update tradeoffs conflict with explicit requirements here. Likewise, do not describe the platform as novel solely because it offers a mod dashboard. Its potential distinction is the combination of low-friction native Windows launch, independent mods, conservative compatibility behavior and native UI integration; some of that still needs qualification.

Reuse review is separate from design study. Codex++ and BetterCodex identify MIT licenses; Script Loader's actual LICENSE is MIT for its loader code with separate third-party/branding terms. Codex Tools explicitly states that it currently includes no license file; Explodex's repository metadata does not identify one. No external code was copied into this project during this research.
