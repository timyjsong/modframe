# Modframe 0.18.10 — Windows alpha

The first Windows alpha of Modframe. Download the prebuilt archive and checksum
from the [release page](https://github.com/timyjsong/modframe/releases/tag/v0.18.10).

## What is included

Modframe adds a mod dashboard to the ChatGPT Windows desktop app. Keep using the
original app launcher and updater. Browse your local mod library, install or
disable mods independently, configure them, and recover from failed mod updates.

Rail Pins is included as an installable mod. Drag a chat onto the native rail to
pin it, select a pin to open its chat under Home, reorder pins, or drag a pin away
to remove it. Local Codex, remote Codex and ChatGPT chats are supported on the
qualified app build. Pins show the selected chat, native activity/unread visuals
and updated titles.

The dashboard includes local package import, per-mod settings, diagnostics, code
rollback and complete removal. The selected Connected slots icon follows the app
theme. Mod toggles and installation take effect without restarting ChatGPT;
installing or updating Modframe itself requires a normal quit/reopen.

## Supported environment

- Windows x64 with ChatGPT package **26.1201.5006.0** and the qualified runtime
  checksum. Other builds are not qualified by this release.
- Modframe **0.18.10**, bundled Rail Pins **0.1.7**, and verified Node **24.24.0**.
  No separate Node installation or compilation is needed for the release archive.
- Ordinary-user installation. No replacement launcher, administrator prompt or
  always-running Windows watcher.

## Installation and recovery

Extract `Modframe-0.18.10-windows.zip`, open PowerShell in the extracted folder,
and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1
```

Quit and reopen ChatGPT normally, then choose **Explore → Modframe** and install
Rail Pins from the Library. Existing mods have their own update controls;
upgrading Modframe does not silently update an independently installed mod.

Use **Manager settings → Uninstall Modframe and all mods** for complete removal,
or `Uninstall.ps1` from the archive if the dashboard is unavailable. Removal
deletes Modframe's saved mod data; code rollback retains it. See the
[installation and recovery guide](windows-installation.md).

Archive SHA-256:

```text
803176f53c6ab03a61e99188990f05f142661ceb87594395dcdb02cdc6cea6fc
```

## Alpha limits

- This is an unofficial, source-available project under the Modframe Community
  License 1.0, not an OSI-approved open-source license. See [LICENSE](../LICENSE).
- Mods run trusted code with your user permissions. Worker isolation is not a
  security sandbox; install only packages you trust.
- ChatGPT updates normally. An unknown host build disables the native adapter
  while retaining mod data; a compatible Modframe release may be required. This
  is not a guarantee against every native failure or future app change.
- The Library is local. A hosted marketplace, automatic manager updates and
  Codex-assisted repair are not included.
- Forced remote disconnect/reconnect, cross-device rename and a complete vendor
  update cycle are not fully qualified. See [Rail Pins acceptance](rail-pins-acceptance.md).

## Verification and feedback

The candidate code's hosted Windows checks pass on Node 22 and 24. Local native,
installer/recovery and archive checks are recorded in
[public-alpha readiness](public-alpha.md). Everyday restart verification confirms
the 0.18.10 backend and active Rail Pins; it does not substitute for the documented
development interaction checks.

For bugs, include versions and a reproduction using synthetic chats in a
[GitHub issue](https://github.com/timyjsong/modframe/issues/new/choose).
Report vulnerabilities through the [private reporting form](https://github.com/timyjsong/modframe/security/advisories/new),
following [SECURITY.md](../SECURITY.md). Do not attach private chat data or account
profiles to either channel.
