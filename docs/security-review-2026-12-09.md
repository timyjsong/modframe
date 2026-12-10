# Security and privacy review — December 9, 2026

This review covers the private Modframe repository at `cf3877b`, its 0.18.6
Windows archive, and the following 0.18.7 candidate fixes. It is a source,
dependency and artifact review with targeted regression checks, not a guarantee
that no vulnerabilities exist. The repository remains private. No signed-in app
profile, credentials, saved pins, desktop input or vendor installation was changed.

## Findings and disposition

| Finding                                                                                 | Evidence and action                                                                                                                                                                                                                                                                             | Status                                                                                                                                              |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vulnerable dependency in the historical native-rail experiment                          | Its separate lockfile used `cross-spawn` 7.0.6, flagged by one critical and two high Windows injection advisories. Updated to 7.1.2 within the existing dependency range. The current manager's dependency graph was already clear; this package is absent from its bundled inventory.          | Fixed in candidate; both npm audits report zero known vulnerabilities.                                                                              |
| Incomplete Windows device-name validation                                               | The importer accepted names such as `COM¹.txt`, `LPT².log`, `CONIN$` and `CONOUT$`. Expanded the shared validator, reject reserved mod IDs, and check paths before reading files. Reproduced acceptance through validation only; no attempt was made to read/write console or hardware devices. | Fixed in candidate; regression checks cover direct package validation and transfer.                                                                 |
| Stale generated files could enter an archive                                            | A synthetic extra file remained in the plugin output after a build, and packaging copies that output recursively. Builds now recreate the generated package directory.                                                                                                                          | Fixed in candidate; synthetic stale-file check passes.                                                                                              |
| Copied Node runtime can remain behind security releases                                 | The existing installation uses Node 24.22.3. Node published 24.24.0/22.24.0 security fixes on December 9. The installer prefers the host's runtime and copies it once; the host updater does not refresh that copy. `npm audit` does not audit Node itself.                                     | Open publication gate: select and verify the maintained runtime distribution/update approach. No runtime was replaced in the everyday installation. |
| GitHub's private vulnerability-reporting feature is unavailable on a private repository | Both status and enable requests returned HTTP 404 while repository metadata confirmed private visibility/admin access. GitHub documents repository advisories/reporting as a public-repository feature.                                                                                         | Reporting route awaits maintainer choice. Do not make the repository public to enable it.                                                           |

Upstream references: [batch-file command injection](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
[argument injection](https://github.com/advisories/GHSA-m6qr-m48x-3xhh),
[follow-up command-injection fix](https://github.com/advisories/GHSA-w3gc-668g-rf8f),
[Windows reserved filenames](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file),
[Node security release](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases),
[GitHub reporting availability](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/repository-security-advisories).

## Privacy and provenance checks

- Gitleaks 8.30.1, downloaded from its official release and checked against the
  published SHA-256, scanned 56 commits across all fetched refs with full history.
  No credential findings. It separately scanned tracked source, the extracted
  release and the existing GitHub issue/PR metadata; no credential findings.
- A supplemental review covered 189 tracked files, 651 reachable Git blobs,
  24 additional local unreferenced blobs, author/committer metadata and ASCII/UTF-16
  content in release binaries. No blobs were skipped by file size. No private user
  paths, account data, credential-shaped values or private/public server addresses
  were identified. IP-shaped matches were loopback addresses and public V8 version
  strings. All author/committer emails were the maintainer's GitHub noreply address.
- No credential files, app profiles, chat captures, databases, saved pin lists or
  debug dumps are tracked. The archive has 35 entries, includes dependency notices,
  and excludes internal planning, test profiles and diagnostic captures. A clean
  rebuilt 0.18.6 archive had the same file contents as the original; archive-byte
  reproducibility is not claimed.
- The final candidate source pass covered 193 files, including the added tests,
  scanner and review document. Its 35 packaged file contents match the tested
  candidate byte-for-byte after the build-output fix; the prior 0.18.6 archive
  retains its original checksum.
- The remote has one collaborator (the owner), no deploy keys, no webhooks, no
  published releases and no uploaded workflow artifacts. Workflow defaults are
  read-only and cannot approve PRs. CI actions are pinned to commits, checkout does
  not retain credentials, and no privileged PR checkout-and-execute trigger is used.
- Third-party license/provenance notices remain separate from the proposed project
  license. Final source-available and contributor terms require maintainer adoption;
  no ownership or relicensing rights over third-party material are inferred.

Raw scans and reproduction logs stay in ignored local `work/security-audit/`.
Public summaries must not attach raw profile files or repeat suspected secrets.

The candidate additionally passed 46 platform checks, 14 Rail Pins checks,
two generated-output cleanliness checks and the experiment's three tests. The
Windows disposable-profile integration passed native plugin loading, offline
Doctor, code restore, complete in-app removal and recovery with broken state;
an unrelated plugin and a junction's target data remained intact. The candidate's
35-entry archive also passed the separate source/history-pattern and Gitleaks
reviews. This does not install or qualify the candidate in the everyday profile.

## Behavior reviewed

Review traced package discovery/import/installation, path containment and file
hashing, per-mod settings/state, code rollback, worker lifetimes, authenticated
named-pipe IPC, UI text/link handling, native navigation messages, profile/process
qualification, activation ownership, and installation/removal boundaries.

Tests cover malformed/unauthenticated IPC requests, forbidden operations, oversized
frames and cross-process runtime selection without exposing snapshots or installing
a mod. Existing checks cover non-executing imports, traversal, collisions, size
limits, tampered packages, independent lifetimes and cleanup. Navigation relays
carry constrained page choices and public labels rather than code or filesystem
operations; package labels are rendered as text and source links require HTTPS.

## Limits and release conditions

Mods are trusted code with the user's privileges. This review does not turn workers
into a sandbox or protect an account from a malicious installed mod. Same-user
filesystem tampering and runtime/OS vulnerabilities remain relevant. The current
manager has no public HTTP/TLS listener; no reachable exploit of the newly published
Node issues was demonstrated. That does not justify distributing an unmaintained
runtime or claiming arbitrary third-party mods are unaffected.

The native adapter uses private host contracts and native code; exact-build guards
reduce compatibility risk but cannot promise crash-free operation or future update
compatibility. No fuzzing of the vendor runtime, independent penetration test or
new full vendor-update cycle was performed here. A passing scan or synthetic test
suite is not evidence for those unperformed checks.

Before publication: review private issue/PR history and
attachments, and obtain explicit publication approval. Closed private-repository
issues become visible when the repository becomes public. No visibility change,
public advisory or automated disclosure is part of this work.

## Follow-up: adopted terms and runtime candidate

The maintainer approved Tim Song as licensor, Contributor Agreement 1.0, private
repository issues for invited testers and a bundled official Node runtime.
Candidate 0.18.8 implements these decisions. The adopted terms are source-available,
not OSI-approved open source; external legal review of the custom commercial clause
has not been performed. The private security template must be replaced and all
confidential reports resolved before publication.

Node 24.24.0 Windows x64 was obtained from nodejs.org. The archive matched the
published SHA-256 checksum; its executable had a valid OpenJS Foundation signature.
The release pins archive/executable/license hashes and keeps the full upstream
license. Installer tests reject missing or altered payloads before profile mutation.
Offline diagnostics verify the installed runtime; future Node security updates are
delivered through Modframe releases, independently of the vendor updater. This
resolves the candidate distribution approach, without changing the everyday
installation's older runtime or claiming that npm audit covers Node itself.

A fresh fetch confirmed all three remote branches were represented locally.
The repeat history scan covered 57 commits and 671 reachable blobs, plus 24
unreferenced local blobs. Gitleaks found no secrets in history, exported source or
the candidate archive. Supplemental UTF-8/UTF-16 checks found no private account
data. The new executable contains upstream addresses, identifiers and strings that
match broad credential patterns; those bytes are identical to the checksum-verified
official binary, not local user data. Author/committer metadata remains the public
GitHub noreply identity. GitHub has one open preparation PR and no issue/review
comments or vulnerability reports; repository visibility remains private.

These are bounded audit results, not a guarantee that no vulnerability or sensitive
value could exist. Recheck the outgoing commit and final archive after changes.
