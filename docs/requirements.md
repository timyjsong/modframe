# Product requirements

Codex Desktop Mods is a Windows framework for independently managed mods inside the native ChatGPT desktop app. Rail Pins is the first bundled mod. Starting with an empty rail when switching from standalone Rail Pins is acceptable.

| Requirement | Acceptance check | Current status |
| --- | --- | --- |
| Independent toggles | Disable a mod from **Mods** while a chat is open. Its UI and listeners are removed, other mods keep working, and the chat stays open. Re-enable it to recover its saved data. Each toggle persists across launches. | Rail Pins and Sidebar Numbers passed the signed-in native toggle and renderer-reload checks. Browser tests cover a full browser restart. |
| Install a mod for the next launch | Put a valid mod folder in the user's mods directory and launch ChatGPT. The manager lists it without a user build step. Discovery on the next launch is sufficient. | Open. Bundled mods are currently discovered at build time. |
| Ordinary Windows launch | After one-time setup, launch from the vendor's Start entry, the user's existing taskbar pin, a fresh pin made from Start, and the vendor-installed executable in its normal activation context. Enabled mods load with the user's usual profile. There is no separate launcher or recurring connection prompt. A background helper is acceptable. | Open. The development runner starts the vendor app with additional arguments. |
| Native operation and updates | The app owns its profile, normal commands, menus, notifications, shutdown, and update flow. Accept an actual vendor update through its normal UI, let it relaunch, and verify the new package version. ChatGPT must remain usable if the manager or a mod fails. | Open. A successful update check is evidence for the check itself. Installation and relaunch need a real version transition. |
| Compatibility after updates | Keep framework data and mod settings outside the vendor package. Keep knowledge of native UI and state in small adapters. When a capability disappears, suspend the affected feature, preserve its data, and keep compatible features running. | Partial. For example, a change to the activity indicator should leave ordinary pin navigation available. Verify failure behavior on each supported capability. |
| Local Doctor for v1 | Run diagnostics even when the in-app manager cannot open. Report the app and framework versions, the launch/attachment result, and which mod capabilities passed, failed, or could not be checked. Running Doctor requires no AI session or upload. | Planned after the native launch and updater investigation. |

The [Windows investigation](windows-launch-and-updates.md) records which launch paths have been tested and how to verify a full update.

## Future repair and contribution workflow

A user can choose **Investigate with Codex** from a Doctor report. The session receives the relevant source and a redacted report, reproduces the failure in an isolated profile, and prepares a patch with a regression test. The user can keep the fix local.

**Contribute fix** is a separate, optional action. Show the destination, diff, test results and proposed PR text before asking permission to publish. With the contributor's authorization, push the reviewed change to a branch in their fork (or a branch they can write to) and open a PR against the project that owns the broken code. Prefer an existing fix or PR when one already covers the failure. Include synthetic reproduction data and relevant versions. Keep account data, chat contents, credentials, local paths and raw logs out of the submission.

A maintainer can review, merge and release the fix through the normal project workflow. That gives the next affected user a tested update without having to diagnose the break again.
