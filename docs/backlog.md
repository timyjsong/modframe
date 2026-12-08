# Platform backlog

## Native sidebar toggle

**Accepted in everyday use on December 8 with 0.17.10.** The user confirmed the dashboard appearance, native sidebar toggle and Back/Forward meet the bar to proceed. Originally deferred on December 3. See the release record for validation and rollback.

The original limitation: ChatGPT hid the wider sidebar and its toggle on global plugin pages, including Mod Manager. Returning Home restored the user's sidebar preference. The same limitation reproduced with a minimal global plugin on Windows package `26.1123.13983.0`.

The development implementation uses a separately qualified native page adapter. Continue to preserve the original Windows launch and native updater. Do not substitute a replacement toggle that cannot operate the native sidebar.

Acceptance means preserving expanded/collapsed state, native toggles, independent mod operation and a usable fallback after adapter removal. `npm run test:native:navigation` now checks both sidebar states, native history and cleanup. It must continue failing on regressions.

Evidence: [navigation investigation](native-navigation.md) and [minimal host reproduction](host-sidebar-reproduction.md).

## Dashboard preference refinements

The user deferred minor dashboard preferences on December 8. Specific refinements have not been listed; do not infer new requirements or let these block Rail Pins work.

## Mod startup deadline

**Fixed in 0.17.10.** The 0.17.9 diagnostic build retained the old deadline and reproduced both failures: the background counter worker became ready at 3.414 seconds, after timeout at 3.202; Rail Pins became ready at 3.125 seconds, after timeout at 3.087. Neither had begun loading its mod when the deadline expired. A deterministic delayed-worker test also failed against the old implementation.

Worker startup now has a bounded readiness handshake before mod execution begins. Native mounting's five-second request fits inside the outer activation allowance. Cancellation and timeouts prevent late messages from changing the outcome. Phase timings remain available in live snapshots. Regression checks cover slow readiness, no readiness, cancellation, late success, delayed native mounting, hung mod code, cleanup and isolation. The Rail Pins test no longer retries the counter; cold-start acceptance now requires every enabled mod to be active. See the release record for native launch results and rollout status.
