# Mod Manager icon catalog

Run `npm run preview:icons` and open the local address printed by the command. `node scripts/icon-catalog.mjs` also writes a self-contained, offline catalog to `outputs/icon-catalog/index.html`.

Three original identity directions share the app's monochrome, rounded visual style: Modules, Dock and Link. Compare them at 16/20/24 CSS pixels, in both themes and in an illustrated rail/dashboard. Select a direction to update the preview and download its SVG. Selection changes only this page; it does not set an app preference or change an installed build. Modules is a provisional development default, not a confirmed master.

The catalog imports the same icon definitions used by the dashboard. It contains only synthetic UI and is excluded from the installed plugin. The standard controls use the attributed Lucide geometry described in [THIRD-PARTY.md](../../THIRD-PARTY.md). Original identity artwork is separate from native controls obtained from the host at runtime.

The development build advertises its mark through standard MCP server icon metadata. The qualified Windows host supplies the Explore and rail button styling and recolors the source vector. Its mask requires opaque black source geometry; supplying a white dark-theme variant makes it faint. No additional native hook is needed for this artwork.

For visual review, check the actual-size samples as well as the enlarged shapes. Look for clipping, weight, centering and overlap in light/dark, hover, selected and keyboard-focus states. The illustrated shell is a design comparison, not evidence of native app integration; that is verified separately in the dedicated headless development profile.
