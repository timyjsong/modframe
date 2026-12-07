# Mod Manager changes

## 0.16.0 development — connection health, 2026-12-07

- Recorded the ordered feature roadmap and the user's confirmation that everyday 0.15.10 works after the ChatGPT update. AI repair is a later milestone after actionable failure reporting, native page parity, Rail Pins acceptance and easier package management.
- Added structured native connection health to dashboard responses, including actionable compatibility/profile/timeout guidance, the tested app build and the enabled mods affected. Raw helper commands, paths and stale diagnostic files do not supply this report. A live connected snapshot supersedes earlier attachment failures.
- Added a contextual notice and Diagnostics details using existing host theme tokens. Disabling an affected mod clears its notice without affecting other mods. A host-blocked mod directs the user to connection recovery instead of a mod retry that cannot reconnect the host. Failed refreshes explicitly label retained status as stale; Diagnostics refresh reads status without refreshing the library or restarting mods.
- Native compatibility checks, attachment behavior, launch registration and mod data formats are unchanged. The error wrapper preserves a machine-readable failure code and the existing startup deadline reports a distinct timeout code.
- Validation: all 25 platform checks passed, including structured failure reporting, independent controls, stale-status recovery and notice layout in light/dark themes at 320, 760 and 1200px. The installed headless native dashboard audit passed on ChatGPT `26.1201.5006.0`, including the new connected status and tested-build display. Failure codes were exercised in synthetic tests; no incompatible DLL was injected into the native app.
- Development deployment: installed 0.16.0 and hash-verified all 18 packaged files. Verified prior-code checkpoint: `0.15.10-20261207-103331`. Removed the development activation task after the audit. The everyday app process/start time and 0.15.10 installation remain unchanged; no everyday restart is required. No remote publication or master promotion is included.

## 0.15.10 — ChatGPT update compatibility, 2026-12-06

- Rebuilt the native adapter for ChatGPT Windows `26.1201.5006.0` and V8 `15.8.62.84`, using the verified official header archive. Exact package, runtime hash and V8 checks remain enforced.
- Consolidated the qualified build identifiers into one recipe shared by native compilation, packaged metadata and diagnostics. Packaging rejects an adapter compiled from a different recipe.
- Added actionable explanations for unsupported app packages, changed runtime binaries and processes that require a normal restart. Doctor compares the installed adapter's recipe with the current package and runtime, preserving version-only diagnostics for older installations.
- Extended the one-shot launch helper's readiness deadline for slow post-update startup; Windows still terminates the task after three minutes. Development 0.15.9 loaded Rail Pins without plugin discovery or debugging, but reported a premature timeout before the runtime became ready.
- Test cleanup now waits for the owned app's exit rather than crash-reporter pipe closure; native rail tests await runtime readiness before opening the dashboard.
- Validation: native compilation and all 21 platform checks passed on the 0.15.9 development candidate; the compatibility and activation-policy checks passed after the startup timing change. Final 0.15.10 passed two no-debugging native package launches with the plugin backend disabled, followed by live install, drag-to-pin, two chat navigations, collapsed-sidebar access, independent disable/re-enable and drag-away. The native dashboard audit passed refresh, details, settings, diagnostics, alignment and narrow-layout checks. Existing host-page UI gaps are unchanged.
- Everyday deployment: installed 0.15.10 and hash-verified 18 packaged files. The running app's PID/start time, saved mod data and preferences remained unchanged. Doctor confirmed the new package and runtime hash, and a read-only Start/task/policy check verified ordinary-user activation and the existing process's restart cutoff. Verified rollback checkpoint: `0.15.8-20261206-051540`; restoring code retains current mod data, but that old adapter remains incompatible with the new ChatGPT build. A normal quit/reopen is required to load 0.15.10; everyday relaunch acceptance is pending. No master promotion or remote publication is included.
- Removed the development activation task after verification; the everyday task remains enabled. Native package tests use the packaged alias in an isolated profile, not a literal click on the everyday Start entry.

## 0.15.8 — native panel measurements and catalog density, 2026-12-03

- Compared full native Plugins and Mod Manager windows, including installed search, instead of comparing only cropped page content. Corrected sidebar row height, typography, section spacing, corners and translucent selection; added independent installed-mod search with Escape and focus restoration. Diagnostics now sits beside Library in the navigation group.
- Matched the native main heading metrics and compact catalog layout: 8px row padding, one-line descriptions, 28px actions and a shared hover surface. Removed redundant normal-status lines while retaining warnings, disabled states and update availability. Details and tooltips retain full descriptions and status. Host font CSS is applied through the SDK alongside theme variables.
- Kept the change inside the dashboard. The native contextual sidebar, its toggle, the extra plugin header and floating chat remain distinct host-integration gaps; the full comparison is documented in `docs/dashboard-visual-checks.md`. No launch, updater, adapter or mod-lifecycle behavior changed.
- Validation: all 20 platform tests passed on 0.15.7; both dashboard suites passed after the final 0.15.8 spacing correction. Installed-search isolation, no-results recovery, focus, hidden normal status and visible error status are covered. The installed 0.15.8 native audit passed row height and typography comparisons, refresh, installed-item details, settings, diagnostics and narrow layout. Full-window captures expose the remaining host differences; verified guest viewport dimensions prevent clipped screenshots from masking dashboard problems.
- Everyday deployment: installed 0.15.8 and hash-verified 17 packaged files. The running app's PID/start time, mod preferences and saved data were preserved. Verified rollback checkpoint: `0.15.6-20261203-161113`. A normal ChatGPT quit/reopen is required to load this version. Development 0.15.6 and 0.15.7 are also retained as verified installer snapshots; the development activation task was removed after testing. Code rollback preserves current mod data. No master promotion or remote publication is included.
- Fixed two test-harness limitations found during the audit: Windows can lock Chromium's port file while it is being read, so the harness also accepts its own spawned child's endpoint announcement and still verifies the browser PID; headless Electron can retain stale iframe dimensions, so viewport checks now resize the owned test frame and assert its actual viewport.

## 0.15.6 — Plugins-style dashboard layout, 2026-12-03

- Replaced the horizontal page buttons with a left panel containing Library, the installed-mod list and Diagnostics. Installed items open their details and update immediately after installation or removal. The panel remains independent of catalog search and becomes an expandable menu in narrow windows.
- Moved refresh into the toolbar beside search and manager settings, using the actual native Plugins page's refresh and settings SVG glyphs. Refresh has a tooltip, accessible name and busy indicator with reduced-motion support. Main headings now identify the selected page, and action feedback is cleared when navigating elsewhere.
- Kept the layout inside the existing plugin guest using host theme variables. No native-adapter, launch, updater or mod-runtime changes were needed. Full removal hides the entire dashboard, including its new panel.
- Validation: all 20 platform tests passed on the 0.15.5 development candidate; both UI suites passed after the final navigation refinement. Checks cover sidebar synchronization and focus, five widths in both themes, refresh success/error recovery and independent mod operations. The installed native guest passed its version check, toolbar refresh, installed-item details and visual audit. The real-rail test passed live install, chat navigation, collapse, independent toggles, drag-to-pin and drag-away.
- Everyday deployment: installed 0.15.6, verified 17 packaged files, and preserved the running app's process/start time, saved mod data and preferences. Verified rollback checkpoint: `0.15.4-20261203-153247`; code rollback retains current pins. A normal ChatGPT quit/reopen is required to load the new dashboard. Development versions 0.15.4 and 0.15.5 were saved before updates. No master promotion or remote publication is included.
- Removed the development activation task after verification. Native screenshot capture now waits for the guest to paint after navigation, preventing stale frames from being mistaken for layout defects.

## 0.15.4 — dashboard polish, 2026-12-03

- Compared the installed dashboard with the actual native Plugins page. Added balanced padding to mod-row hover surfaces and replaced baseline-dependent text action glyphs with centered SVG icons matching the native controls. Host theme colors and font tokens remain in use.
- Improved narrow-window navigation, catalog columns, long metadata, settings fields and short-window dialogs. Search is limited to Library and Installed; hidden dialog actions no longer reserve an empty footer. Added select focus outlines and focus restoration after installing or uninstalling a mod refreshes the catalog.
- Added repeatable headless native dashboard captures and layout regression coverage for light/dark themes, five widths from 320 to 1280 CSS pixels, hover padding, glyph centers, modal focus, search and overflow. Captures and host markup remain outside the repository. Dashboard content stays in the plugin guest; this does not extend the native adapter or change mod lifetime.
- Validation: all 20 platform tests passed on the initial 0.15.3 candidate. The two UI suites passed again after final refinements. Installed native dashboard captures and the real-rail interaction check passed, including live install, drag-to-pin, navigation, collapsed-sidebar access, independent toggles and drag-away. Development iterations 0.15.3 and 0.15.4 were snapshot-verified by the installer.
- Recorded the user's successful everyday native restart and Rail Pins acceptance for 0.15.2. The read-only verifier independently confirmed the original Start registration, successful activation, no debugging and an active Rail Pins mod. The earlier everyday-relaunch acceptance item is complete; an actual vendor update remains untested.
- Final 0.15.4 native captures passed. Two no-debugging cold launches mounted Rail Pins without opening Mod Manager, with cached plugin metadata leaving its backend unstarted. Corrected a test race that inspected the connected host before asynchronous mod activation completed; activation errors still fail the check immediately. No production startup code changed.
- Everyday deployment: installed 0.15.4 and verified all 17 packaged code files against the tested build. The app process/start time, saved mod data and mod preferences remained unchanged. Verified rollback checkpoint: `0.15.2-20261203-150324`; restoring code retains current pins. The current app keeps its existing code until a normal quit/reopen. No standalone master promotion or remote publication is included.
- Removed the development activation task after testing. The everyday task remains enabled at ordinary-user privilege. Its last-result field reflects rejected development-profile activations; those records identify the development process, not a failed everyday launch. The everyday verifier correctly reports that the running app needs a restart to load the newly installed code.

## 0.15.2 — native activation installation, 2026-12-03

- Added ordinary-user installation and removal of a profile-owned Windows activation task. There is no always-running watcher. The helper validates the package, exact runtime hash, profile and process creation time; installation excludes already-open apps. Native source now lives in `manager/native` instead of the experiment directory.
- Native Windows archives include Rail Pins as an available mod, without automatically installing it. The installer initializes its library through ChatGPT's native plugin loader. Installing or toggling the mod is live. Mod Manager remains the only added Explore entry.
- Uninstall disables and removes activation before removing owned code and data. The app-scoped runtime stops, its renderer resources are released, and unrelated plugins remain intact. Added read-only Start-launch verification, activation diagnostics, required V8 notices, and verified code restoration that retains current mod data.
- Routine backend startup no longer rewrites an already-bound installation receipt, preserving activation metadata during an installer update. Activation tasks use normal scheduling priority; no service or sign-in task is added.
- Validation on 0.15.0/0.15.1: disposable installation, repeat installation, applying a verified code snapshot with a data sentinel retained, in-app removal, recovery with corrupt state, task removal and unrelated-plugin/junction preservation passed. A signed-in native removal test passed with Rail Pins active; the subsequent launch had no Mod Manager entry. The reinstalled build passed live install, drag-to-pin, two chat navigations, collapse, independent toggles and drag-away. Two cold launches with the plugin backend disabled also passed. No credential/profile clone was used.
- Final 0.15.2 validation: all 19 platform tests passed, followed by another no-debugging development cold launch with Rail Pins active. The native target validator recognized the running default-profile app and rejected it after applying the installation-time cutoff, without attempting attachment.
- Everyday deployment: installed 0.15.2 over 0.11.0, verified 17 code files against the tested build, preserved existing mod data and the app's PID/start time, and left exactly one least-privilege activation task. Rail Pins is available but not installed. The development activation task was removed after testing. Verified rollback checkpoint: `0.11.0-20261203-140222`; Restore verification passed without applying it. The original Start registration is verified and the running app correctly reports `restart-required`.
- Development 0.15.0 was saved outside the installation before its removal test. The everyday quit/reopen and an actual vendor update remain pending. No master promotion or remote publication is included.

## 0.14.5 development checkpoint — 2026-12-03

- Added an experimental native UI capability, with an authenticated local pipe and per-mod renderer lifetime. Rail Pins is a separately installable package using that capability; Mod Manager remains the only added Explore entry.
- Separated the app-owned mod runtime from temporary MCP dashboard backends. Disconnecting a dashboard client leaves enabled mods running; losing the native host connection stops the runtime. UI state persists independently for each mod and is retained across disablement.
- Qualified an event-driven startup candidate after the user rejected an always-running watcher. A temporary ordinary-user Windows task consumes ChatGPT's package-activation event and starts a hidden, short-lived helper. It changes no launcher or vendor file and enables no debugging endpoint. No persistent task was installed.
- Replaced intermittent launch-time PowerShell queries with native process, package, profile and runtime-hash checks. Both the helper and DLL reject the everyday app. Unknown host binaries fail before attachment. This is a version-specific experiment, not a supported extension API or a native-crash guarantee.
- Validation: two sequential no-debugging cold launches passed on 0.14.5 with the development plugin backend disabled, requiring the event helper's success record and Rail Pins mounted before opening Mod Manager. This rules out cached plugin discovery as the activation source. The 0.14.4 interaction check passed live install, actual-rail placement, drag-to-pin, two chat selections, collapsed-sidebar access, disable/re-enable with retained pins, drag-away and an unaffected second mod. Temporary tasks were removed, the plugin setting restored and synthetic chats archived. Earlier apparent startup passes that lacked helper completion were rejected.
- Bounded startup retries wait for the app's JavaScript context and stop if the target quits. No attachment process remains waiting for future app launches.
- Regression checks: 18 platform tests and seven Rail Pins prototype tests passed. The platform suite ran outside the execution sandbox so its headless browser and named-pipe fixtures could start normally. Temporary-task cleanup restores the development plugin setting even if task cleanup throws.
- Development-only iterations 0.12.0–0.14.5 were snapshot-verified by the installer. The immediate restore checkpoint is `0.14.4-20261203-125534`; the pre-feature checkpoint is `0.11.0-20261203-110102`. Snapshots remain outside the repository and code rollback preserves current mod data. The user-confirmed standalone master remains untouched.
- Everyday Mod Manager remains 0.11.0. No everyday restart is needed for this checkpoint. Production task installation/removal, a real Start-entry acceptance check, remaining chat-type/interaction checks, Plugins-page parity and a real vendor update remain unqualified. Ordinary distribution builds exclude the native experiment and Rail Pins package.

## Unreleased — native Plugins page controls, 2026-12-03

- Recorded the user's successful everyday restart and dashboard discovery for 0.11.0. The native process runs without debugging arguments.
- Made the absence of floating chat buttons and composers an explicit requirement for the dashboard and its subpages, using the built-in Plugins page as the control. This requirement has not been deferred.
- Extended the native comparison to detect both a minimized chat restore button and an expanded host chat surface. The manager and a minimal global plugin each reproduce four failures: missing sidebar controls and unwanted floating chat, from expanded and collapsed Home. Returning Home preserves sidebar preferences.
- Traced floating-chat rendering to the host wrapper and its internal configuration. No plugin-facing suppression setting was found. The plugin-only dashboard does not provide Plugins-page parity; resolving this needs additional host integration.
- Validation: syntax, formatting and diff checks passed. Both native comparisons completed with the expected acceptance failures. The minimal fixture needed one retry after an initialization timeout; it was removed afterward. No chat message was sent.
- No runtime deployment or version bump. Everyday and development installations remain on 0.11.0, and restore checkpoints remain unchanged. The everyday app and input were preserved; no restart is required for these test and documentation changes.

## 0.11.0 everyday rollout — 2026-12-03

- Deferred the missing native sidebar toggle at the user's request. It remains documented and tested as a known limitation, but no longer blocks the initial platform rollout. No sidebar workaround or runtime change is included.
- Installed the tested 0.11.0 platform in the everyday profile, replacing the 0.8.1 native prototype. Removed the prototype's plugin registration, marketplace registration and cached code. Rail Pins and development fixtures remain excluded from the platform distribution.
- Validation: all five deployed code files match the tested development installation by hash. Native inventory reports the new plugin enabled and the old marketplace absent. Offline Doctor reports no saved-state issues. The everyday ChatGPT PID and start time were preserved; a normal restart is needed to refresh the app's plugin entries, and the subsequent everyday launch remains unconfirmed.
- The first native removal attempt encountered a Windows cache lock. Cleanup stopped only the three Node backends whose working directories matched the exact retired prototype cache, then native removal succeeded. No other app or backend was stopped.
- Verified private restore checkpoint: `prototype-0.8.1-20261203-084518`, outside the repository. Current prototype data was retained. The code rollback command passed read-only verification; applying it has not been exercised. It preserves current data rather than restoring historical pins. The standalone master remains untouched.

## Unreleased — current-host qualification, 2026-12-03

- Rechecked platform 0.11.0 against ChatGPT Windows `26.1123.13983.0`. All 15 automated checks passed across the main run and an ordinary-user rerun of the dashboard check, whose browser startup was blocked by the execution sandbox.
- The preserved development installation passed native dashboard, independent toggles, settings and background-work checks. A disposable installation passed native loading, read-only Doctor, complete removal, corrupt-state recovery and preservation of unrelated plugin data. Native navigation remains usable when manager state is corrupt.
- Added a temporary minimal global plugin to separate host layout behavior from the manager dashboard, plus a standard display-mode probe. Both the control and manager lack the native sidebar toggle; requests for inline mode return fullscreen. These remain explicit acceptance failures.
- Rechecked startup without debugging arguments. The manager initialized, but the UI processes exposed no standard Node attach mapping. Ordinary Node descendants provided a positive control. This does not establish a production renderer adapter.
- Native test diagnostics now live outside the repository. The minimal fixture is excluded from release packages and removes its dev-only registration after the test. A local upstream reproduction report is available; nothing was submitted remotely.
- No runtime deployment or version bump. Everyday 0.8.1, development 0.11.0, and existing restore snapshots remain unchanged. The everyday app was not restarted.

## Unreleased — native sidebar acceptance, 2026-11-24

- Adopted the user's clarified Plugins baseline: separate history per rail destination is acceptable; the native sidebar toggle is still required.
- Updated the headless acceptance check to retain Back/Forward observations, test sidebar preference preservation when leaving Mod Manager, and exercise both toggle directions when available.
- Traced the missing toggle to the host's `rail-only` classification of the global plugin route. No supported layout override was found; the sidebar remains unresolved.
- Validation: syntax and diff checks passed. The headless development check reproduced the two missing-sidebar failures and verified that returning Home preserves both expanded and collapsed preferences. A first attempt timed out connecting to the test app; the retry completed and cleaned up. Back/Forward no longer count as failures.
- No runtime change or deployment; installed versions and restore checkpoints remain unchanged.

## Unreleased — native navigation investigation, 2026-11-23

- Added a headless native navigation acceptance check with a built-in Plugins control case, expanded/collapsed sidebar cases, and explicit Back/Forward results.
- Reproduced missing sidebar controls and missing cross-destination Back history on ChatGPT `26.1117.4957.0` with platform 0.11.0. Forward after Back remains untested because Back is disabled. Recorded both as unmet requirements, not fixed behavior.
- Confirmed the user-reported original Start launch belongs to the installed 0.8.1 prototype. No everyday deployment or runtime code change was made; 0.11.0 and its existing restore checkpoint remain unchanged.

## 0.11.0 — 2026-11-20

- Added a prebuilt Windows archive and ordinary-user installer. Installation uses ChatGPT's native plugin commands, preserves normal app launch paths, and copies a verified runtime into the plugin's own files. No vendor files, updater settings or startup registrations are changed.
- Added **Manager settings > Uninstall Mod Manager and all mods**, explicit data-deletion confirmation, and a recovery uninstaller. A temporary Windows-created cleanup process outlives the plugin backend; it registers no service, scheduled task or WMI subscription. Request IDs prevent an old status file from acknowledging a new removal attempt. Removal checks installation ownership and does not follow nested junctions into unrelated data.
- Moved each mod into its own worker. Activation deadlines, cleanup deadlines, unexpected process exits and asynchronous exceptions no longer share the manager's execution thread. Unsupported capabilities still prevent import. Workers provide fault isolation, not a security sandbox.
- Shipped offline `Doctor.ps1` with manager, app-version, package-integrity and removal-state diagnostics. It does not activate mods or upload information.
- Validation: 15 automated checks passed. The Windows installation test uses the native plugin loader and verifies complete removal, recovery with corrupt manager state, read-only Doctor behavior, preservation of another plugin and preservation of a junction target. Native development checks cover the dashboard, startup without debugging, navigation with failed manager initialization, removal confirmation and the subsequent absence of the Explore entry.
- Deployment scope: development profile only. The everyday app is preserved. Original Start-menu cold activation and a real vendor update remain separate acceptance checks.
- Pre-milestone restore checkpoint: commit `1959b7a` and the verified 0.9.3 snapshot at `work/platform-snapshots/pre-installer-0.9.3-20261120-195758`. Code rollback must retain current mod data. No user-confirmed Rail Pins master was changed.

### Development iterations 0.10.0–0.10.10

These builds were confined to disposable or development profiles. The native loader rejected an absolute executable path, so the installer now uses a contained plugin path. Windows PowerShell's detached-process behavior and ChatGPT's plugin-process lifetime required a separately created, hidden cleanup process. The final native test verified both complete removal and the next launch's Explore contents. These iterations are superseded by 0.11.0.

## 0.9.3 — 2026-11-20

- Completed lifecycle tool annotations: arbitrary trusted mod code can modify existing external data, so lifecycle tools do not claim non-destructive behavior.
- Development deployment snapshots 0.9.2 before replacement and retains mod data. The everyday profile remains unchanged.
- Validation: all 13 tests passed. The native dashboard passed the two-mod workflow, and a separate packaged-alias launch initialized the plugin without debugging. Doctor found no issues, all four installed files matched the build, and the development app was closed after testing. The ordinary-user token was verified; no UAC was used.
- Restore checkpoint: `work/platform-snapshots/pre-0.9.3-20261120-191958` contains four hash-verified 0.9.2 files. Restore code only and retain current plugin data.

## 0.9.2 — 2026-11-20

- Corrected MCP tool annotations during release review. Lifecycle actions execute trusted mod code and can perform external work; they do not promise idempotent side effects. Catalog reads remain read-only.
- Deployment scope remains the development profile. The installer preserves a verified 0.9.1 snapshot before updating, with no change to saved mod data.
- The platform suite and native acceptance checks apply to the final build. Everyday-profile deployment and a real vendor update remain separate acceptance steps.

## 0.9.1 — 2026-11-20

- Introduced a platform independent of Rail Pins, with generic manifest discovery, installation snapshots, lifecycle control, settings and per-mod storage.
- Added the native plugin dashboard, live installation and toggles, capability reporting, and a read-only local Doctor.
- Added two development fixtures. They are absent from the distributable plugin.
- Corrected the generated MCP configuration to include the schema identifier required by ChatGPT. Direct MCP transport testing alone did not catch this host packaging requirement.
- Deployment scope: dedicated development profile only. Prior 0.9.0 code was saved in a verified four-file snapshot before replacement. The previous 0.8.1 experiment also has a verified four-file snapshot. Data was retained.
- Validation: 13 core lifecycle, MCP protocol and headless dashboard tests passed. The signed-in native profile passed one Explore entry, two fixture installs, generic settings, independent live toggles and continued work after leaving the Mod Manager page. A separate packaged-alias launch initialized the plugin without debugging arguments and retained both installations. No everyday-profile or vendor-updater deployment was performed.

## 0.9.0 — 2026-11-20

- Initial platform development build. Core and dashboard checks passed, but the packaged host rejected the MCP configuration because its schema identifier was missing. Superseded by 0.9.1.
