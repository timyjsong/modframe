# Codex Desktop Mods

An unofficial framework in development for managing mods inside the Codex desktop app on Windows. Rail Pins is the first planned mod. It puts shortcuts to individual ChatGPT and Codex chats on the narrow navigation rail so they stay visible when the sidebar is collapsed.

## Current code

The repository starts with the pin data model and its tests from Rail Pins 1.4.2. The model keeps track of chat identity across hosts, saved routes and pin order. The in-app manager and framework runtime are planned.

Run the tests from the repository root with Node.js:

```sh
node --test mods/rail-pins/core.test.cjs
```

## First milestone

Open **Mods** inside the desktop app and switch Rail Pins off. Its buttons and menu actions should disappear immediately while a second mod continues working. Switch Rail Pins back on and the saved pins should return in their original order. Each toggle should retain its setting across app restarts.

One runtime will discover local mods and manage their lifecycle. Each mod will own its UI and saved data. A shared adapter will handle the native app components used by multiple mods, giving maintainers one place to repair those integrations after desktop updates.
