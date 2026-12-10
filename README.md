# Modframe

Windows alpha. [Download 0.18.10](https://github.com/timyjsong/modframe/releases/tag/v0.18.10) · [Release notes](docs/release-notes-0.18.10.md) · [Report a vulnerability privately](https://github.com/timyjsong/modframe/security/advisories/new).

Modframe is an unofficial platform for local mods in the ChatGPT desktop app. Its native plugin entry opens a dashboard with a local Library, Installed mods, per-mod settings and diagnostics. Mods have independent activation, cleanup and saved data. Installation and toggles take effect during the running session.

The Windows native build includes Rail Pins as an installable mod. A separately qualified adapter supplies native UI access on the tested ChatGPT build; the plugin-only build supports background mods and reports unavailable capabilities explicitly.

On qualified builds, Modframe uses the native contextual sidebar and toggle, preserves expanded/collapsed state, and has no floating chat. Mod details and settings are full pages with breadcrumbs and native Back/Forward history. The [page adapter](docs/host-page-controls.md) owns these private host contracts separately from mod lifecycle; embedded dashboard navigation remains available without it.

## Install on Windows

This alpha supports Windows x64 and the qualified ChatGPT build **26.1201.5006.0**. Other builds disable native integration until a compatible Modframe release is available. See [compatibility and known limits](docs/release-notes-0.18.10.md#alpha-limits).

Download `Modframe-0.18.10-windows.zip` from the [release page](https://github.com/timyjsong/modframe/releases/tag/v0.18.10), extract it, open PowerShell in that folder, and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1
```

Quit and reopen ChatGPT using your usual Start entry or taskbar icon. Choose **Explore → Modframe**. There is no replacement app launcher, administrator prompt, persistent Windows helper or change to ChatGPT's updater. Installation uses the app's plugin command and the verified Node runtime included in the archive; no separate Node installation or runtime download is needed.

The release archive is already built. For a Git checkout, follow the [native build instructions](docs/windows-installation.md#building-from-source); `npm run build` alone produces a plugin-only package. `npm run package:windows` creates the native archive under `outputs/` after the qualified adapter has been compiled.

To remove the installation, choose **Modframe → Manager settings → Uninstall Modframe and all mods**, then confirm. Quit and reopen ChatGPT normally afterward. This removes this manager's mods, local library, settings and saved mod data. Other plugins and chats remain. If the manager page cannot open, run `Uninstall.ps1` from the extracted archive instead.

See the [installation and recovery guide](docs/windows-installation.md) for the exact storage locations and verification limits.

## Install and update mods

Rail Pins is included in the local Library. Open its details and select **Install**. For another trusted mod, download and extract the author's bundled package, choose **Import mod**, and select the folder containing `mod.json`. Review the author, source, version and release notes, then select **Install**. Importing alone never executes mod code.

To update a mod, import its new package and choose **Update** in its details. Only that mod restarts. If an enabled mod fails during update activation, Modframe selects and reactivates its previous package. **Roll back** switches to the previous verified code while retaining current saved data and compatible settings. It does not undo data migrations or external changes a mod has made. See [package management](docs/package-management.md) for the limits and author guidance.

## Build and test

Use Windows x64, Node.js 22 or 24, and Microsoft Edge for headless UI checks:

```powershell
npm ci
npm run runtime:prepare
npm run test:ci
```

The build outputs a local plugin marketplace under `dist/mod-manager`. Read the [platform guide](manager/README.md) for installation, local packages, the mod API and Doctor.

After compiling the qualified native adapter, for the existing dedicated development profile:

```powershell
npm run build:native
powershell.exe -NoProfile -File manager/install-dev.ps1
npm run test:native
node manager/native-test.mjs --startup-only --observe-startup --require-activation
```

The installer snapshots the previous development build and preserves data. The native checks use separate headless app processes and leave the everyday app running. The UI check uses a local debugging connection only for test input; the cold-start check verifies activation without debugging or plugin initialization and fails if any enabled mod fails. `npm run desktop:dev` opens the dedicated profile visibly when requested.

## Architecture

- `manager/` owns package discovery, installation, lifecycle, storage, settings and the official plugin dashboard.
- Mod packages own their behavior and cleanup. The two packages under `manager/fixtures/` are development tests and are excluded from the distributable plugin.
- Each active mod runs in a worker with a separate event loop. Exceptions, process exits and stuck code can stop that worker without stopping the manager. The manager itself runs outside ChatGPT's renderer.
- Host capabilities are supplied through a separate qualified adapter. Native UI access is not required to open the plugin dashboard or run background mods. Worker bootstrap, mod activation and native mounting have separate bounded allowances.

Local mods are trusted Node code, not sandboxed third-party applications. The current Library contains packages on the user's device. A hosted marketplace, community publishing and AI-assisted repairs are future milestones.

See the [ordered roadmap](docs/roadmap.md) for current priorities, completion checks and ideas under consideration.

Contributor resources: [contribution guide](CONTRIBUTING.md), [security policy](SECURITY.md), [dependency notices and provenance](THIRD-PARTY.md), and [release verification](docs/releasing.md). CI runs the synthetic platform/UI checks; signed-in native qualification remains a separate local gate.

Modframe uses the [Modframe Community License 1.0](LICENSE), copyright Tim Song. Personal use, internal business use and free mods are permitted; covered commercial distribution and paid dependent mods require a separate agreement. This is source-available software, not OSI-approved open source. Third-party components retain their own terms.

See the [requirements](docs/requirements.md), [release notes](manager/CHANGELOG.md), and [native launch investigation](docs/windows-launch-and-updates.md). The current Rail Pins package lives under `mods/rail-pins/platform/`. Earlier prototype source and tests remain under `mods/`, `framework/` and `experiments/native-rail/`; `npm run test:rail-prototype` runs those historical checks separately.
