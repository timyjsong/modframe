# Mod Manager

Mod Manager is an unofficial platform for local mods in the ChatGPT desktop app. Its official plugin entry opens a dashboard with a local Library, Installed mods, per-mod settings and diagnostics. Mods have independent activation, cleanup and saved data. Installation and toggles take effect during the running session.

The current milestone is the manager platform. Rail Pins and the earlier renderer-loading experiments are parked. This release runs trusted background mods through the plugin backend. It reports unavailable capabilities explicitly; it does not supply arbitrary access to ChatGPT's main UI.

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
- Host capabilities are supplied to the runtime through a separate interface. Main-window UI integration is future work and is not required to open or use the manager.

Local mods are trusted Node code, not sandboxed third-party applications. The current Library contains packages on the user's device. A hosted marketplace, community publishing and AI-assisted repairs are future milestones.

See the [requirements](docs/requirements.md), [release notes](manager/CHANGELOG.md), and [native launch investigation](docs/windows-launch-and-updates.md). Earlier Rail Pins source and tests remain available under `mods/`, `framework/` and `experiments/native-rail/`; they are not included in the platform build. `npm run test:rail-prototype` runs those historical checks separately.
