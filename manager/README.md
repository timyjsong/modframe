# Mod Manager platform

Mod Manager is a local ChatGPT desktop plugin. Its single Explore entry opens a dashboard for Library, Installed mods, details, settings and diagnostics. Mods run in the plugin backend and continue working with the dashboard closed. Installation, settings changes and enable/disable take effect in the same app session.

This milestone supports trusted local JavaScript packages. It does not supply access to ChatGPT's main renderer. A mod declaring an unavailable host capability is installed but blocked, with an explanation. Rail Pins and the earlier renderer experiments are parked. A hosted marketplace and third-party sandboxing remain future work.

## Build and test

Use Node.js 22 or later:

```powershell
npm ci
npm run build
npm test
```

The build produces a self-contained local plugin marketplace under `dist/mod-manager`. It bundles the MCP SDK and dashboard; test mods are not bundled into the distributable plugin. The test suite uses synthetic temporary data and a separate headless Edge process.

To install in the existing signed-in development profile, with that development instance closed:

```powershell
powershell.exe -NoProfile -File manager/install-dev.ps1
npm run test:native
node manager/native-test.mjs --startup-only
```

The installer uses the ordinary Codex plugin commands. It saves and hash-verifies the previous development build, requires an increasing version for updates, and removes the earlier `rail-entry` registration from that profile. It does not restart the everyday app, change its package or register a Windows service. `npm run desktop:dev` opens the development app visibly when requested. The test commands use headless processes and disable the test process's vendor updater because app package updates are shared across profiles.

The native UI test uses a debugging connection only as its test driver. The startup-only test starts the packaged alias without that connection and checks plugin initialization. Neither test proves a full vendor update or a cold click on the everyday Start entry.

## Add a local package

A package is a folder containing `mod.json`, its `.mjs` entry, and any bundled code or assets. After the installed Mod Manager has started once:

```powershell
node manager/cli.mjs import C:\path\to\example-mod --development
```

Open Mod Manager, select **Refresh**, then open the mod's details and select **Install**. Omit `--development` to discover the installation under the current `CODEX_HOME` or default Codex home. `--data DIRECTORY` explicitly selects another plugin data directory. The helper only imports a package into the library; it does not execute it.

The library may also contain mod folders directly, with each directory named after its mod ID. Discovery occurs on backend startup and on Refresh. Installed code is copied into a content-addressed package directory and checked before activation. Editing a library copy does not silently replace running code. An explicit Update applies changed library content and restarts only that mod.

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

Settings support boolean, string, number and select fields. The manager validates values, renders the settings form and restarts only the affected enabled mod after a change. `storage.read()` returns the mod's JSON data or `null`; `storage.write(value)` replaces it atomically. Settings and data survive disablement, uninstall and reinstall. Uninstall removes installed code; its library package remains available for reinstall.

Capabilities describe required host functionality, not security permissions. The current plugin backend supplies no main-app UI capability. The host integration can provide named APIs to `createManager`; mods receive only the capabilities they declare. Availability and API-version checks happen before module import.

Local mods are trusted Node code running as the Windows user. Lifecycle cleanup contains ordinary activation failures, but does not sandbox malicious code, stop an infinite synchronous loop, or catch arbitrary asynchronous exceptions in a mod's own callbacks. An uncaught error may restart the plugin backend; it does not execute inside ChatGPT's renderer. Avoid writing directly to stdout, which belongs to MCP. Bundle dependencies before distribution. Packages reject links, hidden files and `node_modules`, and are limited to 256 files and 16 MiB.

## Diagnostics and recovery

The dashboard distinguishes Available, Active, Disabled, Unavailable and Needs attention. An enabled preference does not imply successful activation. Retry reattempts activation without changing saved data. A failing mod's ordinary lifecycle does not stop another mod.

```powershell
node manager/cli.mjs doctor --development
```

Doctor checks saved state, package integrity, settings and backend-process presence without importing mod code or uploading data. The plugin's Diagnostics tab provides live activation results. Corrupt state is reported and preserved. This release does not include AI repair or automated PR creation.

Development deployment snapshots are stored outside source control under `work/platform-snapshots`. Reinstalling a previous plugin build must preserve its `PLUGIN_DATA` directory. Do not restore historical mod data when rolling back code.
