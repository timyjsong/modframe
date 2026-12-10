# Local package management

Modframe owns package validation, installation, activation and code recovery. Individual mods own their behavior and data. ChatGPT owns its launch path, updater and navigation. This milestone adds no download service, repository watcher or per-mod updater.

## User flow

1. Download a bundled mod from an author you trust and extract it. In Modframe's Library, choose **Import mod**, then the folder containing `mod.json`.
2. Review its author, source, version and release notes. Import adds exact validated bytes to the Library without running them. Select **Install** to run the package with your user permissions.
3. Import a replacement package with the same mod ID. Details show the installed version and the available package. **Update** changes only that mod; ChatGPT does not restart.
4. **Roll back to …** selects the previous verified package. Current settings and mod data are retained. Removing a single mod also retains data for reinstall; removing the entire manager deletes that installation's data after confirmation.

Author and source are self-reported. A matching mod ID is not proof of authorship. Review the source of each replacement, including a replacement carrying the same version string. Library changes are explicit local imports, not remote update notifications. Imported source links are never fetched automatically.

Modframe updates are separate: run the installer from a new manager release and quit/reopen ChatGPT normally. ChatGPT's own updater remains independent.

## Recovery contract

Candidates are validated and copied into an immutable, content-addressed directory before the running version stops. Package bytes are checked again before activation. Compatibility and current settings are checked before replacing an installed package.

An enabled mod's update writes a recovery marker before trying the candidate. Success clears the marker and retains the previous code reference. Failed activation restores the previous selection and attempts to reactivate it. If cleanup or the prior activation also fails, that mod reports an error; Modframe does not claim it recovered. On startup, an interrupted update selects the verified prior package before executing code. A damaged recovery package prevents that mod from starting.

Disabled mods remain disabled when updated. Since no activation occurs then, a failure on later enablement requires an explicit rollback. Failures after a successful activation are reported as mod errors; they do not automatically change code versions.

There is one selectable previous version. Rolling back exchanges it with the installed version, allowing a return to the newer package. Uninstall removes installed package copies and their rollback reference. The Library remains available for reinstall.

Code rollback is not a data restore. Candidate code may already have changed its own data, files or external services before failing. Those changes cannot generally be undone by the manager. Authors should use backward-compatible data changes and avoid irreversible work in activation. Current settings remain available across schema additions/removals; incompatible values stop a replacement before activation rather than silently resetting preferences.

## Import bounds

The selected folder is transferred in bounded chunks through the existing app-only plugin tools and authenticated local runtime connection. The backend validates paths, exact offsets, encoding, total bytes and the manifest. Packages may have at most 256 files and 16 MiB. Traversal, links in disk imports, hidden files, `node_modules`, Windows reserved names, alternate data streams and case-colliding paths are rejected. Incomplete transfers do not enter the Library. A single in-memory transfer is permitted per profile; cancel, shutdown, or the next request after five idle minutes releases it.

Normalized metadata is limited to 32 KiB, with at most 64 settings and 32 capabilities. Version and entry strings are limited to 128 and 240 characters. A string setting can declare at most 4096 characters (500 by default); the active settings object has a separate 32 KiB UTF-8 budget. Both metadata and settings limits include JSON encoding. Catalogs are transferred in bounded frames, so a collection of valid mods can exceed one IPC frame without disconnecting the dashboard.

These checks protect the installation boundary, not against hostile mod code. Installed mods are trusted Node code with the user's permissions. Worker isolation contains ordinary faults; it is not a security sandbox. Remote installation, signed provenance, marketplace submission and automatic update channels require a separate design.

## Verification

Platform tests cover unsafe imports, exact-byte hashing compatible with existing packages, chunked runtime transport, dashboard installation, failed-update recovery, manual rollback, interrupted-update recovery, retained data/settings and independent mod lifetimes. `node manager/native-test.mjs --dashboard-audit --package-lifecycle` repeats the dashboard lifecycle in the PID-verified headless development app, using synthetic packages and no model turns. Native cold-start and installation/removal checks remain separate.
