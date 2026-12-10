# Windows installation and removal

## Install

Use the Windows release archive. Extract it before running its installer:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1
```

The installer targets the current Windows user's `CODEX_HOME`, defaulting to `%USERPROFILE%\.codex`. The advanced `-CodexHome DIRECTORY` option selects an isolated profile. It requires the ChatGPT Windows package and its plugin command. The release archive includes a verified official Node runtime and its complete license. It checks both before changing installation state and verifies the installed copy. No system Node installation, runtime download, separate Codex CLI installation or build step is needed for release users.

Quit and reopen ChatGPT normally. **Modframe** appears in Explore. Open it to find Rail Pins in the mod library, select its details, and choose **Install**. Drag chats directly onto the rail after installation; no further app restart is needed. Shortcuts, Start registration, executable aliases, vendor package files and updater settings are not edited. Mods continue running after leaving the Modframe page.

The `ExecutionPolicy Bypass` argument applies only to that PowerShell invocation; the installer does not change the machine's execution policy or request administrator access.

## Files and updates

Version 0.18.6 renames Mod Manager to Modframe. Run the normal installer to upgrade an existing installation; it keeps the same plugin registration and saved mods, settings and pins. The existing `mod-manager` directory names below remain intentional. Do not install a second copy or move the data directories to adopt the new name.

The installation owns three areas inside the selected Codex home:

- `mod-manager/`: installation receipt, local marketplace, recovery scripts and verified previous-code snapshots.
- `plugins/cache/desktop-mods/mod-manager/`: ChatGPT's cache of the installed native plugin, including its copied Node runtime.
- Its assigned directory under `plugins/data/agent-plugins/`: mod library, installed packages, settings, saved data and diagnostics markers.

Plugin registration uses ChatGPT's own `plugin marketplace add` and `plugin add` commands. A per-user task named `ModManager-Activation-<installation-id>` responds to Windows' existing ChatGPT package-activation event. It starts a hidden attachment helper, which exits after startup. The mod runtime runs only while ChatGPT runs; no custom process waits for future app launches. There is no sign-in watcher, Windows service, WMI subscription, package overlay or debugging listener. The installer requires the existing Windows event channel to be enabled and does not change its configuration.

The adapter selects exactly one profile and refuses app processes created before installation. Updating Modframe therefore does not attach new code to the already-running everyday app. Restart ChatGPT normally when convenient to load the new version. The native adapter currently targets Windows x64 package `26.1201.5006.0` and its exact runtime hash. The build, packaged compatibility metadata and Doctor share `manager/native/qualified-build.json`. Unknown binaries are rejected before attachment, preserving mod data for a compatible release.

Run the installer from a newer release to update Modframe. It verifies a snapshot before replacing already installed code, retains mod data and installs the release's bundled runtime. Reinstalling the same version can repair an incomplete installation and replaces the same owned task. ChatGPT's updater does not maintain this runtime. Modframe releases carry runtime security updates; there is no separate background updater. Offline Doctor reports its version and integrity against its release manifest, not whether upstream has published a newer release. Restoring older code also restores its runtime, so prefer a current repaired release for security fixes.

For a code rollback, run `Restore.ps1 -Snapshot <directory>` from the latest complete release archive to verify a checkpoint under this installation's `mod-manager/backups` directory. Add `-Apply` to restore it. Restore snapshots the current code before replacement and retains current mod data; it does not restore historical pins. It uses the recovery release's checksum-verified Node runtime rather than downgrading Node to the snapshot's copy. Dry-run and apply perform the same snapshot, runtime and staging checks; an actual installation still depends on ChatGPT's plugin command and permissions. A restart loads the restored code. Experimental native snapshots older than 0.15 require their original development procedure; plugin-only checkpoints such as 0.11 remain supported. Older code must remain compatible with the recovery runtime; this is a code rollback, not an exact historical environment restore.

If the native plugin API becomes incompatible, the plugin can fail to initialize without replacing ChatGPT's launch path or changing the vendor package. Invalid manager state prevents manager activation; unsupported mod APIs and missing capabilities prevent the affected mod from executing. Worker isolation also contains ordinary asynchronous exceptions, process exits and synchronous loops. Mods remain trusted Node code with the user's permissions; workers are not a security sandbox against malicious code.

## Remove everything

Open **Modframe → Manager settings → Uninstall Modframe and all mods**. The confirmation explicitly lists the data that will be deleted. Cancel leaves the installation intact.

After confirmation, wait for the **Uninstall requested** message. Modframe stops its workers and asks Windows to create one hidden cleanup process through `Win32_Process.Create`. This lets cleanup outlive the native plugin process tree. Cleanup disables and removes the owned launch-event task, stops the app-scoped mod runtime, waits for the manager backend to exit, calls ChatGPT's native plugin-removal commands, then removes only directories identified by its receipt and ownership marker. It does not terminate ChatGPT. No activation task, WMI subscription, background service or scheduled cleanup task remains.

Quit and reopen ChatGPT normally to let removal finish and refresh Explore. Modframe and its mods are gone. Removing the entire manager deletes saved mod data; this is deliberately different from uninstalling one mod, which retains that mod's data for reinstall.

If the page cannot open, quit ChatGPT and use the recovery command from the extracted release or source checkout:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Uninstall.ps1
```

The recovery command asks for confirmation before deleting data. It uses the same ownership checks as the button. If removal fails, the installation keeps an `uninstall-status.json` report and can be retried. Pending removal prevents the manager from activating mods on a later launch. Other ChatGPT plugins, chats, credentials and unrelated directories are preserved.

For read-only diagnostics, run `powershell -NoProfile -ExecutionPolicy Bypass -File .\Doctor.ps1`. This reports app-version support and the activation task separately from manager state. `manager/windows/Verify-Start.ps1` checks the original Start registration, a running default-profile process and its activation result; an already-open process reports `restart-required`. Neither command activates mods. A machine policy that blocks the one-shot cleanup process can require the recovery command after quitting ChatGPT.

## Verification scope

Automated tests exercise mod faults, settings, data retention, package validation and removal confirmation. The Windows installation test uses the actual native plugin loader in a disposable profile, runs two test mods, removes the complete installation and checks that an unrelated native plugin remains installed.

The signed-in development checks use headless app processes with isolated profile directories. They verify the dashboard, packaged-alias startup without debugging, app navigation with broken manager state, the uninstall button, and the absence of the Explore entry after relaunch. They disable the updater only in those test processes because the vendor package is shared with the everyday app.

A cold click on the everyday Start entry and an actual vendor version transition remain release acceptance checks. File preservation and a successful update check do not prove a complete update installation. No universal compatibility guarantee is made for future vendor changes.

## Building from source

Run `npm ci`, then compile the qualified adapter with `manager/native/Build.ps1 -HeadersArchive <V8 include archive>` using the inputs listed in [native attachment](../manager/native/README.md). `npm run package:windows` acquires/verifies the pinned Node runtime and includes it with the adapter, required notices, Rail Pins library, installer, recovery uninstaller and Restore. The first acquisition needs network access; subsequent builds recheck the verified cache. `npm run build` deliberately produces a plugin-only build for platform tests. For a plugin-only Windows installation, run `npm run runtime:prepare` and `npm run build -- --runtime` first. Native builds require the Windows C++ build tools; release-archive users do not.
