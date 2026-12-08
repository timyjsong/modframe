# Public Windows alpha readiness

The initial public release should offer a useful Mod Manager and Rail Pins on an explicitly tested Windows app build. A marketplace, AI repair and universal compatibility with future ChatGPT updates are not release prerequisites.

The repository is not being published by this milestone. The product name and open-source license require the maintainer's decision before publication; a private repository without a license is not yet a reusable open-source release.

## Release gates

- **Product acceptance:** original Start launch; manager dashboard; Rail Pins installation, pinning, navigation and independent toggles; local package import/update/rollback; complete removal and recovery command. Record automated, development-profile and everyday-user evidence separately.
- **Compatibility:** state the tested Windows architecture, ChatGPT package/runtime and supported launch conditions. Unknown host binaries must fail closed. Do not imply that an exact-build qualification guarantees future compatibility or a successful vendor update.
- **Distribution:** build from a clean checkout using documented prerequisites, produce a prebuilt archive, inspect its contents, and test fresh installation, upgrade, rollback and removal. Include all required dependency notices and a checksum. Ordinary users should not compile native code.
- **Repository quality:** review the complete history and release assets for secrets, personal paths, real chats/pins and private captures. Review author metadata as well as file contents. Working-tree checks alone are insufficient. Document the trusted-code model and unsupported cases.
- **Contributor readiness:** choose the license/name, add contribution and private security-reporting guidance, and configure CI for the reproducible platform checks. Native signed-in checks require a separate local test profile and should not claim to run on a generic hosted runner.

## Current evidence and remaining work

The existing release records cover the native dashboard, bounded startup, everyday original-launch acceptance and Rail Pins interactions. Version 0.18 adds local package lifecycle recovery. Its native dashboard lifecycle, cold startup, Rail Pins regression and Windows install/restore/removal checks passed. It is staged for an everyday restart; user acceptance of this version remains pending.

The December 8 readiness pass exported the source to a fresh directory, installed locked dependencies, compiled the native adapter from source with verified headers, built the package and passed all 41 platform tests. It found and corrected Git line-ending differences in copied package metadata and embedded HTML; those differences would otherwise change mod digests across checkouts. All 17 non-PE payload files from the corrected fresh build match the staged release byte-for-byte. Native executable compilation succeeded; bit-for-bit PE reproducibility is not claimed.

The dependency check found Windows spawning advisories in transitive `cross-spawn` 7.0.6. The lockfile now resolves 7.1.2 within the SDK's existing compatible range. A fresh `npm ci` audit reported zero known vulnerabilities and all platform tests passed with the update. The dependency change does not alter shipped JavaScript. See the [batch-file advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) and [follow-up fix](https://github.com/advisories/GHSA-w3gc-668g-rf8f).

A pattern-based review of tracked source and historical Git blobs found no credential-shaped tokens, private user paths or private IP addresses. Historical author/committer emails use GitHub noreply addresses. The 30-entry archive excludes profiles, installed state, fixtures and captures. These checks supplement manual review; they are not proof that every possible sensitive value or distribution obligation has been identified.

Before making the repository public, choose the license and public name, finish dependency-notice/legal provenance review, and establish contributor/security guidance and CI. Confirm the staged version in everyday use, then recheck the latest release against the installed ChatGPT build. Keep this as a readiness list rather than treating the passage of a fixed number of days as a release gate.
