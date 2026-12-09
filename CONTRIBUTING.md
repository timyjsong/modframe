# Contributing to Mod Manager

Mod Manager is preparing for a Windows alpha. The repository remains private and its project license is not selected yet. Until a root `LICENSE` is added, this document does not grant redistribution rights or invite contributions under an unspecified license. Third-party components retain their own licenses.

## Start with a reproducible change

For a bug, describe the action, expected result and observed result. Include the Mod Manager/mod versions, ChatGPT Windows package version and whether the problem also happens with the affected mod disabled. Use synthetic chats and redact diagnostics. Do not attach account profiles, authentication files, chat exports, saved pin lists or screenshots containing private chats. Use [private security reporting](SECURITY.md) for vulnerabilities.

Discuss changes to the public mod API, installation, native attachment, data formats or update behavior before a large implementation. Small bug fixes can come with a focused pull request. The [requirements](docs/requirements.md), [architecture](README.md#architecture) and [roadmap](docs/roadmap.md) describe the intended boundaries:

- ChatGPT owns launch, updates, navigation and chats.
- Mod Manager owns packages, independent mod lifetimes, settings and diagnostics.
- The qualified native adapter owns private host integration.
- Each mod owns its behavior and data. Do not add a manager-only path for a single mod.

## Local development

The automated baseline is Windows x64 with Node.js 22 or 24 and Microsoft Edge installed. No ChatGPT sign-in is needed for these checks:

```powershell
npm ci
npm run test:ci
npm audit --audit-level=high
```

`test:ci` builds the plugin-only package, generates third-party notices, runs the platform and headless dashboard tests serially, then builds/runs the Rail Pins logic tests. Tests use temporary profiles and synthetic data. Match the surrounding formatting; avoid whole-file formatting changes unrelated to the fix. `git diff --check` should pass.

Use [the mod package guide](manager/README.md#add-a-local-package) for a new mod. Package it independently of the manager; document required capabilities and cleanup. Disable/uninstall must release acquired resources. Code rollback retains current data, so changes to persisted data need an explicit backward-compatibility plan.

## Native changes need separate qualification

Read [native build instructions](manager/native/README.md) and [Windows installation](docs/windows-installation.md) before using the native adapter. It targets the exact app/runtime described in `manager/native/qualified-build.json`. Do not bypass that guard to make an unknown build load.

Use a dedicated development profile and the existing headless test driver. Keep the everyday app and desktop input uninterrupted. Development and everyday profiles share the vendor package, so native tests disable the updater only in their own process. Never run a system-wide input driver or restart the user's app as part of a test.

The relevant native gates are dashboard/navigation, Rail Pins interactions, no-debugging cold startup, and installer/restore/removal. See [release verification](docs/releasing.md). A successful hosted CI job does not establish native compatibility or prove an actual ChatGPT update.

## Dependencies and provenance

Commit both dependency declarations and the lockfile when needed. Review upstream license/notice changes, not only package metadata. Builds generate `THIRD-PARTY-NOTICES.txt` and `dependencies.json` from code that contributes to the emitted bundles; missing license text or a lockfile mismatch fails the build. Do not hand-edit generated notices. The [dependency record](THIRD-PARTY.md) explains non-npm components and current provenance limits.

Do not copy code or artwork with unclear redistribution rights. Reuse documented capabilities and native components through the adapter where possible. Record the source, license and modifications for any incorporated third-party material. Do not put secrets, machine-specific paths, account identifiers or private captures in a commit, including test fixtures and commit metadata.

## Pull requests

Explain the concrete problem and resulting behavior. Include relevant test results and distinguish automated, headless native and everyday-user acceptance. State any restart requirement and migration/rollback limits. Add release notes for user-visible changes; deployed changes require a version increment and verified prior-code checkpoint. Restoring code must not overwrite current pins with historical data.

Keep the diff focused and review every staged file before committing. No CLA or DCO workflow is imposed here; the maintainer must choose the project license and contribution terms before public contributions open. Security, privacy and compatibility concerns take precedence over a passing test count.
