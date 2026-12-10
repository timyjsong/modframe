# Release verification

Publish releases only with maintainer authorization. Modframe Community License 1.0, Tim Song and Contributor Agreement 1.0 are adopted. Preserve the private reporting channel in [SECURITY.md](../SECURITY.md); never publish confidential reports or diagnostic captures with a release. Artwork changes must retain their provenance and required notices. See [public-alpha readiness](public-alpha.md) and [third-party components](../THIRD-PARTY.md).

## CI and local gates

`.github/workflows/ci.yml` runs on pull requests, pushes to `main` and manual dispatch. It uses Windows 2025 with Node 22 and 24, headless Edge, read-only repository permission and immutable action revisions. Both dependency lockfiles are audited at every severity. The Node 24 job checks the complete Git history with a checksum-pinned Gitleaks executable and redacted output. Superseded runs are canceled. There are no deployment steps, uploaded artifacts, app credentials or self-hosted runners. Keep fork/untrusted changes on `pull_request`; do not change to a privileged `pull_request_target` checkout-and-run workflow.

The same commands can be run locally:

```powershell
npm ci --no-audit --no-fund
npm run runtime:prepare
npm audit --audit-level=low
npm audit --prefix experiments/native-rail --audit-level=low
powershell.exe -NoProfile -File scripts/check-secrets.ps1
npm run test:ci
```

This rebuilds manager and Rail Pins output with stale-file regression checks, builds a plugin-only distribution, checks notices and runs synthetic platform/UI/Rail Pins logic tests. A GitHub-hosted job has not passed merely because these commands passed locally. Verify both matrix jobs on the final pull request revision or release commit; the first successful hosted run is recorded in [public-alpha readiness](public-alpha.md). A feature-branch push alone does not trigger this workflow unless it updates an open pull request. Hosted private-repository runs consume the owner's Actions allowance; there is no schedule that runs periodically while nobody is working.

Native tests need the exact qualified Windows app, verified V8 headers, C++ tools and a dedicated signed-in development profile. They remain local and are not faked in hosted CI. With the development instance stopped:

```powershell
npm run build:native
powershell.exe -NoProfile -File manager/install-dev.ps1
node manager/native-test.mjs --dashboard-audit --package-lifecycle
node manager/native-test.mjs --rail-acceptance
node manager/native-test.mjs --startup-only --observe-startup --require-activation
node manager/windows-install-test.mjs
```

Compile the adapter first when its source/qualification changes, following the [native instructions](../manager/native/README.md). Use affected checks rather than restarting the user's everyday app for routine changes. Record test process/profile identity and qualification separately from user acceptance. A headless alias launch is not a literal Start-menu click; neither proves an actual vendor update.

## Prepare the archive

1. Review a clean source checkout and its history for secrets/private captures. Use synthetic diagnostics and review author/committer metadata. Run the applicable gates above.
2. Increment the deployed version and retain a verified prior-code checkpoint. Record rollback and restart behavior. Do not promote a confirmed master without user acceptance.
3. Run `npm run package:windows`. It verifies the pinned Node download, rebuilds the generated plugin directory from scratch and produces a versioned ZIP and SHA-256 sidecar. Inspect entries, project/dependency licenses, generated inventory, bundled runtime and source/provenance notes. The archive must exclude installed state, real profiles, credentials and test captures. Scan the extracted archive as well as tracked source; a Git-history scan cannot check untracked build output or embedded binary strings.
4. Exercise installation/upgrade/restore/removal using the built package in an isolated profile. Confirm unrelated plugins/data survive. Keep an honest list of any untested acceptance cases.
5. Obtain everyday acceptance, then publish only with explicit maintainer authorization. No workflow changes visibility, creates releases or pushes packages automatically.

Keep required notices with the distributed code, including the project `LICENSE` in the archive, installed manager and bundled Rail Pins package. Record outside contributors' explicit acceptance before merging. Do not edit accepted Contributor Agreement 1.0 in place when changing its terms; retain it and adopt a separately versioned agreement.

Before each release, review Node's security announcements separately from npm audit. To update the runtime, review the official Windows x64 archive checksum and full license, update the archive/executable/license pins in `manager/windows/node-runtime.json`, then run the preparation, tamper-rejection, installer and native activation checks. Reject checksum failures; never fix them by accepting unreviewed local bytes. No download or update is performed by the installed runtime.

For an initial private-to-public transition, remove any private security issue form, review open and closed issue/PR bodies, comments, attachments, Actions logs and artifacts, and resolve confidential material. Closing an issue is insufficient. Enable and verify GitHub private vulnerability reporting before publishing release assets, or document the maintainer's chosen alternative private channel. For subsequent releases, verify that the reporting channel remains available.
