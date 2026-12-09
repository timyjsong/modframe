# Mod Manager icon catalog

Run `npm run preview:icons` and open the local address printed by the command. `node scripts/icon-catalog.mjs` also writes a self-contained, offline catalog to `outputs/icon-catalog/index.html`.

Study 02 explores the selected Modules direction. On 2026-12-09, the maintainer saved options **1, 3, 4 and 6**, then chose **3 — Open slot** for the next development build. The catalog opens on this shortlist and retains the original numbering:

| Study number | Variation  | Status            |
| ------------ | ---------- | ----------------- |
| 1            | Original   | Saved alternative |
| 3            | Open slot  | Current choice    |
| 4            | Twin slots | Saved alternative |
| 6            | Separated  | Saved alternative |

**All variations** retains all six designs, and the first Modules/Dock/Link study remains under **First directions**. Compare them at 16/20/24 CSS pixels, in both themes and in an illustrated rail/dashboard. Select a variation to update the preview and download its SVG. Selection changes only this page; promoting another saved option is a separate versioned app change.

The catalog imports the original and promoted icon definitions from `manager/ui/icons.mjs`; `managerIcon` selects the current application mark. Saved alternatives and the shortlist live in `modules.mjs`. Exploration and the synthetic preview are excluded from the installed plugin. The standard controls use the attributed Lucide geometry described in [THIRD-PARTY.md](../../THIRD-PARTY.md). Original identity artwork is separate from native controls obtained from the host at runtime.

The development build advertises its mark through standard MCP server icon metadata. The qualified Windows host supplies the Explore and rail button styling and recolors the source vector. Its mask requires opaque black source geometry; supplying a white dark-theme variant makes it faint. No additional native hook is needed for this artwork.

For visual review, check the actual-size samples as well as the enlarged shapes. Look for clipping, weight, centering and overlap in light/dark, hover, selected and keyboard-focus states. The illustrated shell is a design comparison, not evidence of native app integration; that is verified separately in the dedicated headless development profile.
