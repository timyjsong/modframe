# Platform backlog

## Native sidebar toggle

**Implemented in the December 7 development build; everyday rollout pending.** Originally deferred on December 3. The native sidebar and its toggle now work in both states, with the host's own rows, search and routing. See the release record for validation and rollback.

The original limitation: ChatGPT hid the wider sidebar and its toggle on global plugin pages, including Mod Manager. Returning Home restored the user's sidebar preference. The same limitation reproduced with a minimal global plugin on Windows package `26.1123.13983.0`.

The development implementation uses a separately qualified native page adapter. Continue to preserve the original Windows launch and native updater. Do not substitute a replacement toggle that cannot operate the native sidebar.

Acceptance means preserving expanded/collapsed state, native toggles, independent mod operation and a usable fallback after adapter removal. `npm run test:native:navigation` now checks both sidebar states, native history and cleanup. It must continue failing on regressions.

Evidence: [navigation investigation](native-navigation.md) and [minimal host reproduction](host-sidebar-reproduction.md).

## Mod startup deadline

The December 7 headless tests intermittently reported `Mod activation timed out.` for the development Activation Counter during cold app startup. This fixture has no native UI capability; its activation only reads and writes its own small local record. A final no-debugging launch also timed out activating Rail Pins; the next launch passed without a code or settings change. `worker-host.mjs` starts the runtime's default three-second deadline immediately after creating the worker, so the limit includes worker loading as well as mod execution. Timing failures also occurred when the otherwise unchanged runtime suite ran alongside native tests; it passed serially. These observations do not establish which activation phase exhausted the deadline, or prove this is unrelated to the page integration.

Measure worker readiness, mod execution and native mounting separately before changing the runtime contract. Consider bounded readiness and execution deadlines, with coverage for slow readiness, a worker that never becomes ready, hung activation and cleanup. The live Rail Pins independence check reports a counter prerequisite failure and retries that fixture before taking its activation baseline; the cold-start check still fails on any mod activation error. Passing a retry is not evidence that cold-start timing is fixed. No runtime timeout or automatic retry policy is changed in this UI milestone. Resolve this before an everyday rollout.
