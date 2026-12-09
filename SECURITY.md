# Security policy

Modframe is an unofficial local extension platform in private alpha preparation. There is no supported public release yet. Security fixes target the current maintained version and qualified Windows build; older experimental versions are not maintained release lines.

## Reporting privately

Do not disclose a vulnerability, exploit, credentials or private chat content in a public issue or pull request.

During private preparation, invited collaborators should [open a security issue](https://github.com/timyjsong/modframe/issues/new?template=security_report.yml&title=Security%20report) in this private repository. Verify that GitHub still marks the repository **Private** before submitting details. Reports are visible to all repository collaborators, not only the maintainer. If the template is unavailable, create a blank private issue with affected versions, a synthetic reproduction and impact. No public security mailbox has been designated. GitHub's repository security advisories and private vulnerability-reporting feature are [available for public repositories](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/repository-security-advisories); they cannot be enabled on this private repository. Do not change repository visibility just to enable them.

Before public launch, replace the temporary security issue form with a private-reporting contact link, enable and test GitHub private vulnerability reporting or provide an alternative private contact, and review all issue/PR history and attachments. Ordinary issues become public if the repository is made public; closing an issue does not preserve confidentiality. Keep confidential reports in a separate private repository or approved private store and remove their original sensitive content and attachments before publication; preserve only a reviewed disclosure with the reporter's agreement. Do not publish while any report's confidentiality is unresolved. This policy does not imply that a public reporting route is already available.

Once enabled, use the repository's **Security → Report a vulnerability** form. If that option is absent, request a private contact from the maintainer without posting vulnerability details. Include affected versions, the smallest reproduction using synthetic data, expected/observed behavior and likely impact. Exclude account tokens, profile directories and real chats. Do not test against other people's accounts or data.

## Boundaries

- Mods are trusted Node code with the user's permissions. Workers isolate ordinary faults; they are not a security sandbox. Renderer mods also execute inside ChatGPT's document.
- Native attachment is qualified against an exact host/runtime. Unknown binaries are rejected. Qualification does not guarantee that native code cannot crash, or that future ChatGPT updates will be compatible.
- Importing a folder validates/copies its bytes but does not execute it. Installation/update/rollback can execute mod code. A matching mod ID or author string is not verified provenance.
- Rollback changes code, retains current data and cannot undo a mod's external effects or irreversible migrations.
- The manager uses authenticated local IPC and no public network listener. Package-path validation, ownership checks, profile isolation and launch/update integrity are security-relevant.
- Node.js itself is outside npm's dependency audit. Windows releases bundle a pinned official Node runtime, verified at build and installation, with its complete license. Modframe releases maintain that runtime; ChatGPT's updater does not. Offline Doctor checks installed bytes against their release manifest, not against the latest upstream release. Review Node security releases before each Modframe release. Updating this runtime does not update the vendor app's separate embedded runtime.

Reports of arbitrary trusted mod code doing what its user permissions allow should describe an additional boundary violation, such as execution before install, escaping the selected package directory, cross-profile attachment or removal of unrelated data. Maintainers should review dependency audit results and preserve current user data during repair; there is no promise of automatic AI repair or automatic disclosure.
