# Rail Pins changes

## 0.1.3 — open pinned chats under Home, 2026-12-08

- Opening a pin selects the native Home destination and navigates to the saved chat through the app's router. Previously, a sidebar-row click could open the chat inside the current destination's history; the generic route-message fallback also did not reliably navigate.
- Reuse the app's destination-scoped `visit` operation and live router context. Keep the integration in Rail Pins, discover contracts without bundled module identifiers, and report unavailable navigation rather than opening inside an unrelated page. No manager API, native adapter, launch, updater or pin-data format changes are required.
- Preserve the complete saved route, including remote host identity. Resolve the current contexts for each click, retain native history, and handle failed navigation without an unhandled rejection or work after mod disposal.
- Regression coverage checks Home selection from Plugins, Space and Mod Manager, both sidebar preferences, native Back/Forward, drag-to-pin, drag-away and independent disable/re-enable. Synthetic tests cover local, remote and ChatGPT routes, creating Home, unavailable host contracts and router failure. The old 0.1.0 build failed the new Home-selection check.
- Validation: all 11 core, navigation and prototype checks passed. Final 0.1.3 passed the full installed native interaction suite and a packaged-alias launch without debugging or plugin initialization. Both Rail Pins and the independent counter started without opening Mod Manager. Native navigation used a disposable local chat; remote host and ChatGPT route preservation were tested synthetically.
- Everyday deployment: updated only the Rail Pins library and installed package through the existing runtime. Version 0.1.3 is active, with bytes matching the tested development package. Saved pins, mod settings, other mods and the app process/start time remained unchanged. No restart is required; Mod Manager stays at 0.17.10. Verified prior-code checkpoint: `rail-pins-0.1.0-everyday-20261208`. Restoring the old mod package retains current pins. No remote publication or standalone master promotion is included.
- Development candidates 0.1.1 and 0.1.2 have verified code checkpoints; 0.1.1 exposed the ineffective generic route event and was never deployed to the everyday app. The development activation task was removed after final verification.

## 0.1.0 — initial platform package

Rail Pins became an independently installed mod with saved pins, native rail controls, drag gestures, chat status and title updates. The retired standalone release has its own historical version sequence.
