# Mod Manager

Mod Manager is an unofficial platform for local mods in the ChatGPT desktop app. Its official plugin entry opens a dashboard with a local Library, Installed mods, per-mod settings and diagnostics. Mods have independent activation, cleanup and saved data. Installation and toggles take effect during the running session.

The current milestone is the manager platform. Rail Pins and the earlier renderer-loading experiments are parked. This release runs trusted background mods through the plugin backend. It reports unavailable capabilities explicitly; it does not supply arbitrary access to ChatGPT's main UI.

The native sidebar toggle is a [backlogged host integration issue](docs/backlog.md#native-sidebar-toggle). It is absent on the current global plugin page and does not block the initial platform rollout. Leaving Mod Manager preserves the sidebar preference. Separate Back/Forward history for each rail destination matches the accepted built-in Plugins baseline. Version 0.11.0 does not fix the missing control.

The host also adds an unwanted floating chat to the manager page. Removing it is an open requirement, not an accepted difference from Plugins. The [host control investigation](docs/host-page-controls.md) records why the current plugin interface does not provide full Plugins-page behavior.

## Install on Windows

Extract the Windows release archive, open PowerShell in that folder, and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1
```

Quit and reopen ChatGPT using your usual Start entry or taskbar icon. Choose **Explore → Mod Manager**. There is no replacement app launcher, administrator prompt, persistent Windows helper or change to ChatGPT's updater. Installation uses the app's plugin command and copies an available Node runtime into the plugin's own files.

In a Git checkout, run `npm ci` and `npm run build` first. Building from source requires Node.js 22 or later; the release archive is already built. `npm run package:windows` creates that archive under `outputs/`.

To remove the installation, choose **Mod Manager → Manager settings → Uninstall Mod Manager and all mods**, then confirm. Quit and reopen ChatGPT normally afterward. This removes this manager's mods, local library, settings and saved mod data. Other plugins and chats remain. If the manager page cannot open, run `Uninstall.ps1` from the extracted archive instead.

See the [installation and recovery guide](docs/windows-installation.md) for the exact storage locations and verification limits.

## Build and test

Use Node.js 22 or later:

```powershell
npm ci
npm run build
npm test
```

The build outputs a local plugin marketplace under `dist/mod-manager`. Read the [platform guide](manager/README.md) for installation, local packages, the mod API and Doctor.

For the existing dedicated development profile:

```powershell
powershell.exe -NoProfile -File manager/install-dev.ps1
npm run test:native
node manager/native-test.mjs --startup-only
```

The installer snapshots the previous development build and preserves data. The native checks use separate headless app processes and leave the everyday app running. The UI check uses a local debugging connection only for test input; the startup-only check verifies plugin initialization without one. `npm run desktop:dev` opens the dedicated profile visibly when requested.

## Architecture

- `manager/` owns package discovery, installation, lifecycle, storage, settings and the official plugin dashboard.
- Mod packages own their behavior and cleanup. The two packages under `manager/fixtures/` are development tests and are excluded from the distributable plugin.
- Each active mod runs in a worker with a separate event loop. Exceptions, process exits and stuck code can stop that worker without stopping the manager. The manager itself runs outside ChatGPT's renderer.
- Host capabilities are supplied to the runtime through a separate interface. Main-window UI integration is future work and is not required to open or use the manager.

Local mods are trusted Node code, not sandboxed third-party applications. The current Library contains packages on the user's device. A hosted marketplace, community publishing and AI-assisted repairs are future milestones.

See the [ordered roadmap](docs/roadmap.md) for current priorities, completion checks and ideas under consideration.

See the [requirements](docs/requirements.md), [release notes](manager/CHANGELOG.md), and [native launch investigation](docs/windows-launch-and-updates.md). Earlier Rail Pins source and tests remain available under `mods/`, `framework/` and `experiments/native-rail/`; they are not included in the platform build. `npm run test:rail-prototype` runs those historical checks separately.
