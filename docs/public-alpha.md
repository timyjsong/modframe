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

The existing release records cover the native dashboard, bounded startup, everyday original-launch acceptance and Rail Pins interactions. Version 0.18 adds local package lifecycle recovery. The package lifecycle has explicit tests; its native results and rollout state belong in the release record after verification.

Before making the repository public, complete the fresh-checkout build and full-history/asset review, choose the license and public name, and establish the contributor/CI files. Recheck the latest release against the installed ChatGPT build. Keep this as a readiness list rather than treating the passage of a fixed number of days as a release gate.
