# Independent review follow-up — December 10, 2026

Three reviewers independently inspected `f93b26a`, using fresh contexts without
the earlier audit notes. Their scopes were repository hygiene/history, external
input and failure handling, and permissions/dependencies. They found four Medium
issues and one Low robustness issue, with no High findings or confirmed secrets.
Candidate 0.18.9 addresses those findings. This is defensive review and regression
testing, not a penetration test or a guarantee that all vulnerabilities are absent.

## Secrets and repository hygiene

The independent review covered 199 tracked files, 58 commits, 702 reachable blobs,
24 additional local unreferenced blobs and author/committer metadata. No committed
credentials, personal profile paths or private chat fixtures were identified.
Release and outgoing-source checks are repeated after the fixes; raw reports stay
in ignored local work directories. The new source and 42-entry archive passed
Gitleaks; supplemental UTF-8/UTF-16 review classified matches as loopback addresses,
public V8 version strings and unchanged upstream runtime/license content. A passing Git-history scan does not inspect
GitHub issue attachments or establish publication approval.

## Input handling and failure modes

| Severity | Finding | Remediation and evidence |
| --- | --- | --- |
| Medium | Large package metadata or a large library could exceed the IPC response limit after import, preventing subsequent dashboard connections. | [Manifest validation](../manager/manifest.mjs) bounds metadata and settings independently. [The transport](../manager/service-protocol.mjs) batches catalog collections into bounded UTF-8 frames while preserving the full snapshot API. Tests cover byte limits, coalesced reads, terminal responses and reconnecting to a legitimate catalog larger than 1 MiB. |
| Medium | The client deadline covered candidate startup but could expire before failed-update cleanup and prior-package recovery finished. | [The operation budget](../manager/timeouts.mjs) includes both startups, native mounting and cleanup, plus transport headroom. A fake-clock test drives the actual client through 55 seconds of simulated recovery, receives its terminal result, and separately verifies an unanswered operation still times out. |
| Low | Unexpected worker message shapes could throw in the supervisor's message handler. | [Worker event validation](../manager/worker-messages.mjs) checks object/type/required fields before dispatch. The supervisor reports the error and terminates only that worker. Validator cases and the existing worker lifetime/isolation tests pass. Workers remain trusted-code fault isolation, not a security sandbox. |

## Permissions, rollback and dependencies

| Severity | Finding | Remediation and evidence |
| --- | --- | --- |
| Medium | Restore used historical runtime files with the current installer's runtime pin; its dry run returned before detecting the mismatch. | [Restore](../Restore.ps1) restores manager code with the recovery release's verified runtime. Dry-run and apply share snapshot, runtime and staging checks. Disposable installation tests restore a synthetic older checkpoint without runtime metadata, whose historical executable is an inert placeholder, and verify the current runtime and saved-data sentinel afterward. This is a code rollback, not a historical runtime downgrade. |
| Medium | Uninstall could remove a plugin before discovering that its marketplace belonged to a different installation. | [Registration ownership checks](../manager/windows/Common.ps1) run before activation removal and again before either registration mutation. Mocked CLI tests cover matching, absent, foreign, duplicate and shared registrations; unverifiable ownership causes zero removal calls. Disposable removal checks retain an unrelated plugin and junction target. |

Both dependency audits report zero known vulnerabilities. The bundled runtime and
its notices retain the reviewed checksums; these fixes add no dependency, network
service, elevated permission or change to the vendor updater. All 55 platform,
14 Rail Pins and two build-cleanliness checks pass locally. A sandboxed first run
could not start the test browser/PowerShell checks; the ordinary-user run passed.
Native development dashboard/package lifecycle, local/remote/ChatGPT rail
interactions and cold packaged-alias activation passed. The first dashboard run
timed out locating native Plugins; an unchanged rerun passed without extending
deadlines. Its cause remains unconfirmed. The verified 0.18.6 backend and worker
also activated under recovery Node 24.24.0 in an isolated fixture without a native
adapter. Payload verification and rollback checkpoint details are recorded in
the [changelog](../manager/CHANGELOG.md).

The everyday installation is unchanged. Hosted CI must pass on the final PR
revision, and publication still requires explicit maintainer approval and the
confidentiality steps in [release verification](releasing.md).
