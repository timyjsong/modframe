# Modframe platform

Modframe is a local ChatGPT desktop plugin. Its single Explore entry opens a dashboard for Library, Installed mods, details, settings and diagnostics. Mods run in the manager runtime and continue working after leaving the Modframe page. Installation, settings changes and enable/disable take effect in the same app session.

The platform supports trusted local JavaScript packages. A mod declaring an unavailable host capability is installed but blocked, with an explanation. The [native adapter](native/README.md) adds `app.ui` and an app-scoped runtime on qualified Windows app versions. Native archives include Rail Pins as an available library package. A hosted marketplace and third-party sandboxing remain future work.

## Build and test

Use Node.js 22 or later:

```powershell
npm ci
npm run runtime:prepare
npm run build
npm test
```

The build produces a self-contained local plugin marketplace under `dist/mod-manager`. It bundles the MCP SDK and dashboard; test mods are not bundled into the distributable plugin. The test suite uses synthetic temporary data and a separate headless Edge process.

After compiling the qualified native adapter, install in the existing signed-in development profile with that development instance closed:

```powershell
npm run build:native
powershell.exe -NoProfile -File manager/install-dev.ps1
npm run test:native
node manager/native-test.mjs --startup-only --observe-startup --require-activation
```

The development installer delegates to the same Windows installer shipped to users, with an explicit development profile. It saves and hash-verifies previous code, preserves data and uses ChatGPT's native plugin commands. It does not restart the everyday app, change its package or register a Windows service. `npm run desktop:dev` opens the development app visibly when requested. The test commands use headless processes and disable the test process's vendor updater because app package updates are shared across profiles.

The native UI test uses a debugging connection only as its test driver. The cold-start check starts the packaged alias without debugging or plugin initialization, verifies every enabled mod and records bounded startup phase timings outside the repository. It performs no activation retry. Neither test proves a full vendor update or a literal click on the everyday Start entry.

`npm run test:native:navigation` separately checks native Back/Forward, sidebar preservation, floating-chat absence and page-adapter cleanup; see [native navigation acceptance](../docs/native-navigation.md). The harness restores the development sidebar preference and quits only its spawned development app.

`node manager/native-test.mjs --sidebar-control --display-modes` runs the same comparison against a temporary minimal plugin, probes the standard display-mode requests, and removes the fixture afterward. `--navigation --display-modes` probes the installed manager instead. Reports and failure screenshots are stored outside the repository under the development profile's `diagnostics` directory. See the [host reproduction report](../docs/host-sidebar-reproduction.md).

## Add a local package

A package is a folder containing `mod.json`, its `.mjs` entry, and any bundled code or assets. Choose **Import mod** in the dashboard and select that folder, then review its details and select **Install**. A package can contain up to 256 files and 16 MiB. Import does not execute code or change the installed version. Package authors should distribute bundled folders without hidden files, links or `node_modules`.

The command-line helper remains available for development:

```powershell
node manager/cli.mjs import C:\path\to\example-mod --development
```

Open Modframe, select **Refresh**, then open the mod's details and select **Install**. Omit `--development` to discover the installation under the current `CODEX_HOME` or default Codex home. `--data DIRECTORY` explicitly selects another plugin data directory. The helper only imports a package into the library; it does not execute it.

Optional manifest fields `author` (80 characters), `source` (an HTTPS URL without credentials, up to 2048 characters), and `releaseNotes` (4000 characters of plain text) appear in mod details. These are publisher-supplied metadata, not verified identity. Source links open only on user request. No remote registry or download is involved.

The library may also contain mod folders directly, with each directory named after its mod ID. Discovery occurs on backend startup and on Refresh. Installed code is copied into a content-addressed package directory and checked before activation. Editing a library copy does not silently replace running code. An explicit Update applies changed library content and restarts only that mod.

Updates retain a verified previous-package reference. Failed activation during an enabled mod's update restores its prior package; an interrupted update is recovered before startup activation. Disabled mods remain disabled when updated. Their code is first executed when enabled, so activation failure then requires an explicit rollback. Manual rollback exchanges the installed and previous package references. Other mods keep running. Rollback retains current data and settings, including settings absent from the older schema, and rejects incompatible current setting values before stopping healthy code. Authors must keep stored data backward-compatible if they want older code to read it. See [the package lifecycle contract](../docs/package-management.md).

## Mod API 1

```json
{
  "id": "example-mod",
  "name": "Example Mod",
  "version": "1.0.0",
  "apiVersion": 1,
  "description": "A small example mod.",
  "entry": "index.mjs",
  "capabilities": [],
  "settings": {
    "label": { "type": "string", "label": "Label", "default": "Example" }
  }
}
```

```javascript
export function activate({
  settings,
  storage,
  signal,
  onCleanup,
  capabilities,
}) {
  const saved = storage.read() ?? { activations: 0 };
  storage.write({ activations: saved.activations + 1, label: settings.label });

  // Register cleanup as soon as a resource is acquired.
  const timer = setInterval(() => {
    /* background work */
  }, 1000);
  onCleanup(() => clearInterval(timer));
}
```

`activate` may return a cleanup function or a promise resolving to one. Activation has a deadline. On failure or disablement the signal aborts and registered cleanup functions run in reverse order. A cleanup registered after cancellation runs immediately. State writes through a stopped context are rejected. Put side effects in `activate`, not module-level code, and register cleanup before awaiting further work.

The supervisor allows up to 15 seconds for its worker to become ready before authorizing mod import. The mod then has a three-second execution allowance; mods declaring `app.ui` receive an additional five seconds for the separately bounded native mounting request. These are total wall-clock limits, not renewable budgets for each phase. Cleanup has its own three-second limit. A startup timeout terminates the unready worker without running mod code, and late messages cannot revive a failed activation. Live snapshots include phase timings for local diagnosis; they contain no chat content and are not saved as mod preferences.

Settings support boolean, string, number and select fields. The manager validates values, renders the settings form and restarts only the affected enabled mod after a change. `storage.read()` returns the mod's JSON data or `null`; `storage.write(value)` replaces it atomically. Settings and data survive disablement, uninstall and reinstall. Uninstall removes installed code; its library package remains available for reinstall.

Capabilities describe required host functionality, not security permissions. The plugin-only build supplies no main-app UI capability. Host integration is a separate dependency of `createManager`; mods receive only declared capabilities. The native adapter passes an authenticated pipe descriptor into workers and exposes `app.ui.mount()` through a worker-side client. Availability and API-version checks happen before module import.

Each mod's backend runs in a separate worker with a bounded activation and cleanup deadline. Worker termination contains infinite synchronous loops, asynchronous exceptions and calls to `process.exit`; the manager and other workers remain available. Heap limits bound the worker's JavaScript heap, not every native allocation. Mods remain trusted Node code with the Windows user's permissions. Worker isolation is not a security sandbox. The experimental `app.ui` capability executes a trusted renderer bundle inside ChatGPT; a renderer loop can block that document and is outside worker fault isolation. Avoid writing directly to stdout, which belongs to MCP. Bundle dependencies before distribution. Packages reject links, hidden files and `node_modules`, and are limited to 256 files and 16 MiB.

## Diagnostics and recovery

The dashboard distinguishes Available, Active, Disabled, Unavailable and Needs attention. An enabled preference does not imply successful activation. Retry reattempts activation without changing saved data. A failing mod's ordinary lifecycle does not stop another mod.

```powershell
node manager/cli.mjs doctor --development
```

Doctor checks saved state, package integrity, settings and backend-process presence without importing mod code or uploading data. The plugin's Diagnostics tab provides live activation results. Corrupt state is reported and preserved. This release does not include AI repair or automated PR creation.

The dashboard also reports native-integration health from its current connection attempt. It distinguishes a compatible connection, a build without native integration, a rejected host build, a profile/restart condition and a startup timeout. It shows the adapter's tested ChatGPT build, not an inferred installed version. Affected enabled mods receive a notice linking to Diagnostics; disabled and unrelated mods remain independently manageable. Refresh on Diagnostics only reads status. If status cannot be read, the UI labels its retained values as stale. These checks do not launch a repair, reconnect the adapter or weaken its compatibility guards.

Verified code snapshots live under the selected Codex home's `mod-manager/backups` directory. Restore retains the current mod data. Do not restore historical mod data when rolling back code.

## Windows distribution and removal

See the [Windows guide](../docs/windows-installation.md). The production installer is `Install.ps1`; `manager/install-dev.ps1` selects only the isolated development profile. `npm run package:windows` creates a prebuilt archive, including the recovery uninstaller. It excludes fixture mods, tests, profiles and development screenshots.

`npm run test:windows-install` verifies registration through the installed ChatGPT plugin loader, complete self-removal and preservation of an unrelated plugin. `node manager/native-failure-test.mjs` temporarily corrupts only synthetic mod state in the dedicated development profile, verifies that the manager fails while ChatGPT navigation works, and restores the exact state bytes. `node manager/native-test.mjs --uninstall` exercises the confirmation button; `--expect-absent` checks the following development launch.

Ordinary mod uninstall retains its settings and saved data. **Uninstall Modframe and all mods** permanently removes the entire installation and its data after confirmation. The manager stops its workers, acknowledges a one-shot hidden cleanup process and exits. The cleanup process uses the app's current plugin CLI, removes only receipt-owned paths and then removes its temporary scripts. It is not a startup service or app launcher.
