# Security policy

Modframe is an unofficial local extension platform in private alpha preparation. There is no supported public release yet. Security fixes target the current maintained version and qualified Windows build; older experimental versions are not maintained release lines.

## Reporting privately

Do not disclose a vulnerability, exploit, credentials or private chat content in a public issue or pull request.

During private preparation, authorized collaborators should contact the maintainer through their existing private collaboration channel. No public security mailbox has been designated. GitHub's repository security advisories and private vulnerability-reporting feature are [available for public repositories](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/repository-security-advisories); enabling the feature on this private repository was rejected on December 9, 2026. Do not change repository visibility just to enable it.

Before public launch, the maintainer must enable and test GitHub private vulnerability reporting or provide an alternative private contact. A private repository's ordinary issues are visible to everyone who has repository access and become public if the repository is made public; closing an issue does not preserve confidentiality. Review all issue/PR history and attachments before any visibility change. This policy does not imply that a public reporting route is already available.

Once enabled, use the repository's **Security → Report a vulnerability** form. If that option is absent, request a private contact from the maintainer without posting vulnerability details. Include affected versions, the smallest reproduction using synthetic data, expected/observed behavior and likely impact. Exclude account tokens, profile directories and real chats. Do not test against other people's accounts or data.

## Boundaries

- Mods are trusted Node code with the user's permissions. Workers isolate ordinary faults; they are not a security sandbox. Renderer mods also execute inside ChatGPT's document.
- Native attachment is qualified against an exact host/runtime. Unknown binaries are rejected. Qualification does not guarantee that native code cannot crash, or that future ChatGPT updates will be compatible.
- Importing a folder validates/copies its bytes but does not execute it. Installation/update/rollback can execute mod code. A matching mod ID or author string is not verified provenance.
- Rollback changes code, retains current data and cannot undo a mod's external effects or irreversible migrations.
- The manager uses authenticated local IPC and no public network listener. Package-path validation, ownership checks, profile isolation and launch/update integrity are security-relevant.
- Node.js itself is outside npm's dependency audit. The current installer copies an existing runtime and does not automatically refresh it when ChatGPT updates. Review the runtime's security release status separately; the December 9 review records an unresolved runtime-update requirement before public release.

Reports of arbitrary trusted mod code doing what its user permissions allow should describe an additional boundary violation, such as execution before install, escaping the selected package directory, cross-profile attachment or removal of unrelated data. Maintainers should review dependency audit results and preserve current user data during repair; there is no promise of automatic AI repair or automatic disclosure.
