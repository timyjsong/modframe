# Platform backlog

## Native sidebar toggle

**Deferred by the user on December 3, 2026; non-blocking for the initial platform rollout.**

ChatGPT hides the wider sidebar and its toggle on global plugin pages, including Mod Manager. Returning Home restores the user's sidebar preference. The same limitation reproduces with a minimal global plugin on Windows package `26.1123.13983.0`.

Revisit when the host exposes a compatible layout capability or an independently qualified native-shell adapter becomes available. Keep the original Windows launch and native updater intact. Do not add a replacement toggle that cannot operate the native sidebar.

Completion means that Mod Manager preserves the expanded/collapsed sidebar and exposes the native toggle in both states, with no mods installed and with a background mod active. Keep `npm run test:native:navigation` reporting the current failures until those checks pass.

Evidence: [navigation investigation](native-navigation.md) and [minimal host reproduction](host-sidebar-reproduction.md).
