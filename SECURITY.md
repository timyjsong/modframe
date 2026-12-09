# Security policy

Mod Manager is an unofficial local extension platform in private alpha preparation. There is no supported public release yet. Security fixes target the current maintained version and qualified Windows build; older experimental versions are not maintained release lines.

## Reporting privately

Do not disclose a vulnerability, exploit, credentials or private chat content in a public issue or pull request.

During private preparation, authorized collaborators should contact the maintainer through their existing private collaboration channel. No public security mailbox has been designated. Before public launch, the maintainer must enable and test GitHub private vulnerability reporting or provide an alternative private contact. This policy does not imply that either route is already available.

Once enabled, use the repository's **Security → Report a vulnerability** form. If that option is absent, request a private contact from the maintainer without posting vulnerability details. Include affected versions, the smallest reproduction using synthetic data, expected/observed behavior and likely impact. Exclude account tokens, profile directories and real chats. Do not test against other people's accounts or data.

## Boundaries

- Mods are trusted Node code with the user's permissions. Workers isolate ordinary faults; they are not a security sandbox. Renderer mods also execute inside ChatGPT's document.
- Native attachment is qualified against an exact host/runtime. Unknown binaries are rejected. Qualification does not guarantee that native code cannot crash, or that future ChatGPT updates will be compatible.
- Importing a folder validates/copies its bytes but does not execute it. Installation/update/rollback can execute mod code. A matching mod ID or author string is not verified provenance.
- Rollback changes code, retains current data and cannot undo a mod's external effects or irreversible migrations.
- The manager uses authenticated local IPC and no public network listener. Package-path validation, ownership checks, profile isolation and launch/update integrity are security-relevant.

Reports of arbitrary trusted mod code doing what its user permissions allow should describe an additional boundary violation, such as execution before install, escaping the selected package directory, cross-profile attachment or removal of unrelated data. Maintainers should review dependency audit results and preserve current user data during repair; there is no promise of automatic AI repair or automatic disclosure.
