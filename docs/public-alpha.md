# Public Windows alpha readiness

The initial public release should offer a useful Mod Manager and Rail Pins on an explicitly tested Windows app build. A marketplace, AI repair and universal compatibility with future ChatGPT updates are not release prerequisites.

The first Windows alpha is **Modframe 0.18.10** at `timyjsong/modframe`. The maintainer authorized merging and publication on December 10 after everyday restart verification. Modframe Community License 1.0 under Tim Song and Contributor Agreement 1.0 were adopted on December 9. This is a source-available release, not an OSI open-source release. The public security policy uses GitHub private vulnerability reporting; the temporary private-preparation issue form is removed. Historical evidence below retains the scope and limits of each earlier check.

## Release gates

- **Product acceptance:** original Start launch; manager dashboard; Rail Pins installation, pinning, navigation and independent toggles; local package import/update/rollback; complete removal and recovery command. Record automated, development-profile and everyday-user evidence separately.
- **Compatibility:** state the tested Windows architecture, ChatGPT package/runtime and supported launch conditions. Unknown host binaries must fail closed. Do not imply that an exact-build qualification guarantees future compatibility or a successful vendor update.
- **Distribution:** build from a clean checkout using documented prerequisites, produce a prebuilt archive, inspect its contents, and test fresh installation, upgrade, rollback and removal. Include all required dependency notices and a checksum. Ordinary users should not compile native code.
- **Repository quality:** review the complete history and release assets for secrets, personal paths, real chats/pins and private captures. Review author metadata as well as file contents. Working-tree checks alone are insufficient. Document the trusted-code model and unsupported cases.
- **Contributor readiness:** finalize licensing and contribution terms, apply the selected name, add contribution and private security-reporting guidance, and configure CI for the reproducible platform checks. Native signed-in checks require a separate local test profile and should not claim to run on a generic hosted runner.

## Current evidence and remaining work

The maintainer approved the Connected slots artwork and staged 0.18.10 for
everyday use on December 10. All 27 installed payload files match the tested
development build; saved state/data and the running app process were preserved.
The 26-file everyday rollback `0.18.6-20261210-100028` is verified. Offline Doctor
verifies the bundled runtime and host qualification, and the original Start
entry remains intact. After the maintainer reported a normal quit/reopen,
read-only checks verified the new everyday process, the 0.18.10 backend, successful
Windows activation and a connected native adapter with Rail Pins active. Status
records belong to the new process; no debugging flags are present. Rail Pins
remains independently installed at 0.1.6; the bundled 0.1.7 adds the license notice
without changing behavior. This verifies startup and activation, not a new manual
interaction pass. Artwork approval and restart confirmation do not authorize
publication; the maintainer subsequently authorized it separately. See the
[alpha release notes](release-notes-0.18.10.md).

Candidate 0.18.9 addresses the four Medium and one Low findings from the
[independent review follow-up](security-review-2026-12-10.md): bounded metadata and
catalog transport, complete recovery deadlines, worker message validation,
ownership checks before removal, and rollback with the recovery release's verified
runtime. All 55 platform, 14 Rail Pins and two build-cleanliness checks pass, as do
disposable installation/restore/removal and native development lifecycle, rail and
cold-start checks. The verified 0.18.6 backend also runs on the recovery runtime.
Its development rollback is `0.18.8-20261210-090233`; that qualification preserved
the then-current everyday 0.18.6 installation.
The repeated first-run native Plugins timeout is documented in the changelog;
the unchanged dashboard rerun passed. No new everyday acceptance or publication
approval is implied.

The [December 9 security review](security-review-2026-12-09.md) found and fixed an
outdated experiment dependency, incomplete Windows device-name validation and
stale generated-output inclusion. Version 0.18.8 adds the adopted terms and a
verified official Node 24.24.0 runtime with its full license. The installer rejects
missing or changed runtime files before modifying installation state. Modframe
releases maintain this runtime; the installed product downloads nothing to update
it. GitHub's private reporting feature
cannot be enabled while the repository itself remains private; private issues
are the temporary intake, visible to all invited repository collaborators.

Candidate 0.18.8 passed 46 platform, 14 Rail Pins and two build-cleanliness checks,
both dependency audits, runtime tamper rejection, disposable installation/restore/
Doctor/removal, the native dashboard/package lifecycle, local/remote/ChatGPT rail
interactions and cold packaged-alias activation with no debugging or plugin
initialization. All 27 development payload files and the 26-file prior-code
snapshot were verified; temporary development activation was removed. The first
dashboard run timed out opening native Plugins and the unchanged rerun passed;
the cause was not established. Everyday receipt and app process were preserved.
Hosted checks must pass on the final submitted commit; these local results are
not a substitute for that gate.

The existing release records cover the native dashboard, bounded startup, everyday original-launch acceptance and Rail Pins interactions. Version 0.18 adds local package lifecycle recovery. Its native dashboard lifecycle, cold startup, Rail Pins regression and Windows install/restore/removal checks passed. It is staged for an everyday restart; user acceptance of this version remains pending.

The December 8 readiness pass exported the source to a fresh directory, installed locked dependencies, compiled the native adapter from source with verified headers, built the package and passed all 41 platform tests. It found and corrected Git line-ending differences in copied package metadata and embedded HTML; those differences would otherwise change mod digests across checkouts. All 17 non-PE payload files from the corrected fresh build match the staged release byte-for-byte. Native executable compilation succeeded; bit-for-bit PE reproducibility is not claimed.

The dependency check found Windows spawning advisories in transitive `cross-spawn` 7.0.6. The lockfile now resolves 7.1.2 within the SDK's existing compatible range. A fresh `npm ci` audit reported zero known vulnerabilities and all platform tests passed with the update. The dependency change does not alter shipped JavaScript. See the [batch-file advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) and [follow-up fix](https://github.com/advisories/GHSA-w3gc-668g-rf8f).

A pattern-based review of tracked source and historical Git blobs found no credential-shaped tokens, private user paths or private IP addresses. Historical author/committer emails use GitHub noreply addresses. The 30-entry archive excludes profiles, installed state, fixtures and captures. These checks supplement manual review; they are not proof that every possible sensitive value or distribution obligation has been identified.

The December 9 preparation adds [contributor guidance](../CONTRIBUTING.md), [security policy](../SECURITY.md), issue/PR templates and a Windows CI matrix for Node 22/24. The workflow passed actionlint 1.7.12. Its commands passed locally on Node 24.15.0 and from a fresh source copy on Node 22.24.0: 45 platform tests and 14 Rail Pins tests on each. A fresh npm audit reported zero known vulnerabilities.

After the authorized private push and [PR #1](https://github.com/timyjsong/modframe/pull/1), the [first hosted CI run](https://github.com/timyjsong/modframe/actions/runs/48318222819) passed on Windows 2025 with Node 22.23.5 and 24.22.3 at commit `98c7e99`. Each job passed all 45 platform and 14 Rail Pins tests with no skipped tests and zero known vulnerabilities reported by npm audit. No CI fixes or retries were needed. This establishes the hosted synthetic checks, not signed-in native compatibility. The repository remains private and the PR is unmerged.

Version 0.18.1 generates complete upstream JavaScript license/NOTICE texts and a hashed inventory from the actual bundle inputs. Nine packages contribute code. The native archive also carries V8 and Microsoft STL notices. The installer now requires and verifies the selected Node runtime's license. See [third-party provenance](../THIRD-PARTY.md), including ext-apps' licensing transition and the distinction between STL and Microsoft runtime terms.

The clean source copy compiled the qualified native adapter, produced the 34-entry Windows archive and passed isolated installation, code restore, offline Doctor, complete removal and recovery checks. Unrelated plugin/data and junction targets were preserved. Archive review verified its checksum and notice files and found no private-path or credential-shaped patterns in UTF-8/UTF-16 scans of its payloads. Those scans supplement review rather than proving all sensitive data absent. This preparation does not change the development or everyday installation; no restart is needed. Native dashboard interaction tests were not repeated because their code did not change.

Version 0.18.4 selects the original Open slot artwork and replaces embedded host SVG copies with attributed Lucide controls. The headless native dashboard audit passed with the selected SVG; the catalog retains the saved alternatives. Release preparation reran all 45 platform and 14 Rail Pins tests on Node 24.15.0, with no skips, and npm audit reported zero known vulnerabilities. Review of 189 tracked files, 592 historical blobs, outgoing commit metadata and the 35-entry archive found no private-data patterns. The archive includes the full icon notices and excludes the design catalog and profile data. See [PR #1](https://github.com/timyjsong/modframe/pull/1) for hosted results on the submitted revision.

Everyday installation 0.18.4 matched all 22 tested development payload files at staging. Saved state and pin data were unchanged, the existing app process was preserved, and the prior 0.18.0 code snapshot was independently verified. The original Start entry and ordinary-user activation remained in place; offline diagnostics matched the qualified app/runtime. The user subsequently confirmed the everyday rollout and selected Open slot artwork on December 9. This acceptance does not qualify a newer release.

The Modframe rename preserves the existing repository ID, private visibility and PR #1. Version 0.18.6 keeps the installed plugin/server/tool identities, routes, activation ownership and data paths. All 45 platform and 14 Rail Pins checks passed locally; npm audit reported zero known vulnerabilities. Native development checks passed sidebar/history behavior, local/remote/ChatGPT pin interactions and a packaged-alias startup with no debugging, no plugin-backend initialization and no manager page opened. The initial 0.18.5 candidate also passed the dashboard and package lifecycle audit. The final 35-entry archive includes the required notices and passed checksum and private-data-pattern checks. Current release deployment and installer results are recorded in the [changelog](../manager/CHANGELOG.md).

Final installer/restore/diagnostics/removal checks passed with the native payload while preserving an unrelated plugin and junction target. Everyday 0.18.6 is staged: all 22 payload files match the tested build, both saved state/data files are unchanged, and the existing ChatGPT process was preserved. The prior 0.18.4 snapshot was independently verified. Original Start registration and ordinary-user activation remain intact; the existing app reports `restart-required`. Everyday acceptance of the renamed release awaits a normal quit/reopen.

Before making the repository public:

- Preserve the adopted license and contributor acceptance records. A legal review of the custom commercial/dependent-mod clause is recommended before broader distribution; no external legal review or universal enforceability is claimed.
- Preserve the accepted Connected slots artwork and saved alternatives, including Open slot. Native components obtained at runtime remain a separate case from redistributed artwork.
- Replace the private security issue template before publication, review all open/closed issues, PRs, comments and attachments for confidentiality, and enable/test GitHub private vulnerability reporting or a chosen private contact. Closing an issue is not a confidentiality measure.
- Confirm the installed release in everyday use and recheck the final candidate against the installed ChatGPT build. Require passing CI on the final PR revision before merging, and explicit authorization before publication.

See [release verification](releasing.md) for the repeatable gates. Keep this as an evidence-based readiness list rather than treating the passage of a fixed number of days as a release gate.
