# Security policy

Modframe is an unofficial local extension platform in Windows alpha. Security fixes target the current maintained release and qualified Windows build; older experimental versions are not maintained release lines. See the [release page](https://github.com/timyjsong/modframe/releases) for the current version and compatibility limits.

## Reporting privately

Do not disclose a vulnerability, exploit, credentials or private chat content in a public issue or pull request.

Use [GitHub's private vulnerability report form](https://github.com/timyjsong/modframe/security/advisories/new), also available under **Security → Report a vulnerability**. Reports go to the repository maintainers through GitHub's private advisory workflow, not the public issue tracker.

Include affected Modframe, mod and ChatGPT versions, a minimal reproduction using synthetic data, expected and observed behavior, and likely impact. Exclude account tokens, profile directories and real chats. Do not test against other people's accounts or data.

If the form is unavailable, open an issue asking only for a private contact. Do not include vulnerability details or attachments there. No separate security mailbox has been designated. Reports and remediation details are not automatically published; maintainers coordinate any public disclosure with the reporter.

## Boundaries

- Mods are trusted Node code with the user's permissions. Workers isolate ordinary faults; they are not a security sandbox. Renderer mods also execute inside ChatGPT's document.
- Native attachment is qualified against an exact host/runtime. Unknown binaries are rejected. Qualification does not guarantee that native code cannot crash, or that future ChatGPT updates will be compatible.
- Importing a folder validates/copies its bytes but does not execute it. Installation/update/rollback can execute mod code. A matching mod ID or author string is not verified provenance.
- Rollback changes code, retains current data and cannot undo a mod's external effects or irreversible migrations.
- The manager uses authenticated local IPC and no public network listener. Package-path validation, ownership checks, profile isolation and launch/update integrity are security-relevant.
- Node.js itself is outside npm's dependency audit. Windows releases bundle a pinned official Node runtime, verified at build and installation, with its complete license. Modframe releases maintain that runtime; ChatGPT's updater does not. Offline Doctor checks installed bytes against their release manifest, not against the latest upstream release. Review Node security releases before each Modframe release. Updating this runtime does not update the vendor app's separate embedded runtime.

Reports of arbitrary trusted mod code doing what its user permissions allow should describe an additional boundary violation, such as execution before install, escaping the selected package directory, cross-profile attachment or removal of unrelated data. Maintainers should review dependency audit results and preserve current user data during repair; there is no promise of automatic AI repair or automatic disclosure.
