# Codex Desktop Mods

An unofficial Windows mod framework for the Codex desktop app. The Mods panel lets you turn individual mods on or off while the app is running. Each mod keeps its saved data when disabled.

See the [product requirements](docs/requirements.md) for the v1 scope and the [Windows launch and update investigation](docs/windows-launch-and-updates.md) for the current release blockers.

## Try the manager

With Node.js 22 or later installed, run the following from this checkout:

```sh
npm ci
npm run preview
```

Open [the local preview](http://127.0.0.1:4173) and click **Mods**, the sliders button on the narrow rail. The preview starts with two sample pins. Drag **Roadmap** onto the rail, change its position, then turn **Rail Pins** off. The pins disappear and **Sidebar Numbers** continues numbering the chat list. Turn Rail Pins on to restore the saved order. Reopening the preview at the same address restores each toggle.

You can also open the built `dist/index.html` directly in Edge or Chrome. The file preview has its own saved settings.

The preview runs the desktop renderer bundle against a sample chat list. It stores data in this browser profile under the preview's origin. The manager keeps its own pins.

## Try it in a separate native window

On Windows with the ChatGPT desktop package installed, run `npm run desktop:dev`. The command opens the official app with a separate development profile under `%LOCALAPPDATA%\CodexDesktopMods\Development`. On first use, sign in there. **Mods** appears when the navigation rail mounts. Use the same command on subsequent launches to reuse that profile's pins and mod settings. Quit the development instance to end the session.

## Add a bundled mod

Create a directory under `mods/` with a manifest named `mod.json` and an entry named `index.js`. The next build discovers it automatically. The directory name must match the manifest ID.

```json
{
  "id": "sidebar-numbers",
  "name": "Sidebar Numbers",
  "version": "0.1.0",
  "defaultEnabled": true
}
```

Export a synchronous `activate({ app, storage, signal })` function. Use the app adapter for shared native UI anchors. `storage.read()` and `storage.write(value)` read and write JSON under the mod's ID. An absent value reads as `undefined`. Bind event listeners to `signal`, and register cleanup as you acquire other resources. The runtime aborts that signal when the mod is disabled or its activation fails. Each activation receives a fresh signal. Bundled mods execute in the same renderer and are trusted code.

Sidebar Numbers is a minimal example. Rail Pins also adapts native chat titles, activity indicators, and menus, which can change with desktop releases.

## Verification

Run routine tests from your usual Windows account. With the experiment's dependencies installed, `npm run test:workbench` checks the queue and verifies that the native backend serves the current sidebar plugin build using disposable data. To check the original Windows Start entry on a separate desktop, see [Windows Workbench](tools/windows-workbench/README.md).

```sh
npm test
```

This builds `dist/desktop-mods.js`, runs the pin model and lifecycle tests, and exercises the manager in headless Edge. The browser test uses its own temporary profile and restarts the browser to check persistence. Set `DESKTOP_MODS_BROWSER=chrome` to use an installed Chrome instead.

On Windows, `npm run test:native` checks a newly launched headless desktop process with disposable data. It verifies two-mod toggling if the fresh profile exposes a rail. If the app requires sign-in first, it checks that the manager stays dormant and reports the native interaction test as skipped.

For a signed-in rail check, run `npm run test:native:signed-in` with the development instance closed. It runs headlessly using the saved development profile and closes its own process when finished. Two synthetic pins and tab-scoped storage exercise mod isolation, pin order, and the disabled setting across a renderer reload. On first use, or if ChatGPT requires authentication again, `npm run desktop:signin` opens the dedicated sign-in window and closes it once the rail appears. After a reboot, the headless check can run as soon as you sign into your usual Windows account.
