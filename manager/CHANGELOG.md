# Mod Manager changes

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
- Validation: 13 core lifecycle, MCP protocol and headless dashboard tests passed. The signed-in native profile passed one Explore entry, two fixture installs, generic settings, independent live toggles and continued work after closing the manager. A separate packaged-alias launch initialized the plugin without debugging arguments and retained both installations. No everyday-profile or vendor-updater deployment was performed.

## 0.9.0 — 2026-11-20

- Initial platform development build. Core and dashboard checks passed, but the packaged host rejected the MCP configuration because its schema identifier was missing. Superseded by 0.9.1.
