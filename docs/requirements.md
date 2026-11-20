# Product requirements

Codex Desktop Mods is a Windows framework for independently managed mods inside the native ChatGPT desktop app. Rail Pins is the first bundled mod. Starting with an empty rail when switching from standalone Rail Pins is acceptable.

| Requirement | Acceptance check | Current status |
| --- | --- | --- |
| Administrator-free installation | Install, use, update and remove Mod Manager as the signed-in Windows user. Product setup requires no administrator access or UAC prompt. Evaluate development-fixture privileges separately from the distributed product. | Open. The loading mechanism must pass this check together with ordinary Start activation and native app updates. |
| Independent toggles | Disable a mod from **Mods** while a chat is open. Its UI and listeners are removed, other mods keep working, and the chat stays open. Re-enable it to recover its saved data. Each toggle persists across launches. | Rail Pins and Sidebar Numbers passed the signed-in native toggle and renderer-reload checks. Browser tests cover a full browser restart. |
| Manager dashboard | Use the built-in Plugins page as the UX reference. Mod Manager is the only entry the installation adds to Explore. Its Library lists available mods and Installed shows the user's installations. Each listing leads to details, install or uninstall, and settings. A mod's everyday actions happen in the app with the manager closed. | In the signed-in development profile the manager installs Rail Pins live. Dragging a sidebar chat onto the rail pins it. Disabling and re-enabling restores its saved icon in the same session. |
| Install a mod for the next launch | Put a valid mod folder in the user's mods directory and launch ChatGPT. The manager lists it without a user build step. Discovery on the next launch is sufficient. | Open. Bundled mods are currently discovered at build time. |
| Ordinary Windows launch | After one-time setup, launch from the vendor's Start entry, the user's existing taskbar pin, a fresh pin made from Start, and the vendor-installed executable in its normal activation context. Enabled mods load with the user's usual profile. There is no separate launcher or recurring connection prompt. A background helper is acceptable. | A locally installed plugin opened a saved Codex chat through the signed-in development app's native Explore menu. The original Start entry and other ordinary launch paths still need cold-launch verification. |
| Native operation and updates | The app owns its profile, normal commands, menus, notifications, shutdown, and update flow. Accept an actual vendor update through its normal UI, let it relaunch, and verify the new package version. ChatGPT must remain usable if the manager or a mod fails. | Open. A successful update check is evidence for the check itself. Installation and relaunch need a real version transition. |
| Compatibility after updates | Keep framework data and mod settings outside the vendor package. Keep knowledge of native UI and state in small adapters. When a capability disappears, suspend the affected feature, preserve its data, and keep compatible features running. | Partial. For example, a change to the activity indicator should leave ordinary pin navigation available. Verify failure behavior on each supported capability. |
| Local Doctor for v1 | Run diagnostics even when the in-app manager cannot open. Report the app and framework versions, the launch/attachment result, and which mod capabilities passed, failed, or could not be checked. Running Doctor requires no AI session or upload. | Planned after the native launch and updater investigation. |

The [Windows investigation](windows-launch-and-updates.md) records which launch paths have been tested and how to verify a full update. The [native loader findings](native-loader-findings.md) describe a successful renderer marker in an isolated runtime copy and a separate version-scoped Windows overlay experiment. They leave original Start activation, signed ordinary-user installation and the real updater checks open.

## Milestones for switching to the manager

For daily use, install Rail Pins once, close Mod Manager, and drag a chat’s sidebar row onto the narrow rail. A click opens the chat on its owning host. Dragging a pin away removes it. The host supplies the chat’s identity and title. Install, enable and disable should take effect in the running app whenever the host supports it. Daily-use acceptance requires the gesture from an ordinary app launch.

1. **Independent mods.** In a signed-in development profile, toggle Rail Pins off and on, keep Sidebar Numbers active, and restore pin order after a reload.
2. **Original Start entry.** Install the manager once. On a cold launch from ChatGPT's registered Start entry, open the manager from the native rail or Explore menu. Record the launch source and verify the manager opens with the usual profile and without extra launch arguments.
3. **Daily use.** From that same launch, pin a ChatGPT chat and a Codex chat to the narrow rail. Check navigation, drag-to-pin, reorder, drag-away, rename, selected state, working and unread indicators. Toggle the mod, restart the app, and verify the saved pins and the other mod's setting. Provide a reversible install before switching over. Standalone is retired for everyday use. Importing its pins is optional.
4. **Release readiness.** Exercise the in-app updater with the manager installed. Verify the other Windows activation paths, drop-in mods on next launch, and local Doctor before publishing v1.

### Rail Pins acceptance checks

- Rail Pins owns a **Pinned chats** section inside ChatGPT’s narrow rail, below the existing pinned items. Only Mod Manager appears in Explore as a result of this installation. Chat buttons follow the rail’s focus order, tooltip behavior and display scaling. Each pin identifies the chat and its owning host.
- A click counts as navigation when the intended conversation becomes visible. Test two successive selections, including a return to a previously opened pin. The native rail passed for a local Codex chat in 0.5.0 and for a connected SSH chat in 0.6.0. Both checks matched the active thread and its owning host.
- Drag a chat from its sidebar title onto the rail, reorder it within **Pinned chats**, then drag it off the rail to unpin. The existing rail buttons keep their order. Chat buttons remain accessible when the wider sidebar is collapsed. Repeat from the original Windows Start entry with Mod Manager closed.
- Verify local Codex, remote Codex and ChatGPT conversations separately. Renaming a chat, switching chats, and finishing a background turn should update its tooltip, selection, and activity indicator.
- On a machine that previously ran standalone, distinguish the process Windows started from any second process using legacy launch arguments. Record which process displayed the manager and which supplied the per-chat icons.

## Future repair and contribution workflow

A user can choose **Investigate with Codex** from a Doctor report. The session receives the relevant source and a redacted report, reproduces the failure in an isolated profile, and prepares a patch with a regression test. The user can keep the fix local.

**Contribute fix** is a separate, optional action. Show the destination, diff, test results and proposed PR text before asking permission to publish. With the contributor's authorization, push the reviewed change to a branch in their fork (or a branch they can write to) and open a PR against the project that owns the broken code. Prefer an existing fix or PR when one already covers the failure. Include synthetic reproduction data and relevant versions. Keep account data, chat contents, credentials, local paths and raw logs out of the submission.

A maintainer can review, merge and release the fix through the normal project workflow. That gives the next affected user a tested update without having to diagnose the break again.

## Future community marketplace

The longer-term goal is for independent authors to publish mods and for users to discover, install, update, and remove them in the manager. The bundled mods can use the same package format. Publishing, hosting, and catalog review are future design decisions.
