import { brandIcons } from "../../manager/ui/icons.mjs";

// Study-only variants: none is bundled into or selected by the installed app.
export const moduleVariants = [
  {
    ...brandIcons.find((icon) => icon.id === "modules"),
    name: "Original",
    caption: "The original frame, with one lifted tile.",
    strength: "The reference: a compact frame with a distinct removable piece.",
    tradeoff: "The interrupted upper edge is slightly busier at small sizes.",
  },
  {
    id: "modules-aligned",
    name: "Aligned",
    caption: "The same slots, with the tile sitting flush.",
    strength: "A calmer silhouette; every outer edge shares the same bounds.",
    tradeoff: "The smaller tile has less emphasis at 16 pixels.",
    body: '<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/><path d="M4 12h8v8M12 12V4"/><rect x="15" y="4" width="5" height="5" rx="1.25"/>',
  },
  {
    id: "modules-open-slot",
    name: "Open slot",
    caption: "A wider opening and a more prominent tile.",
    strength: "Emphasizes the slot and removable piece with fewer inner lines.",
    tradeoff: "The upper-left area is open rather than a closed compartment.",
    body: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/><path d="M4 12h8v8"/><rect x="14" y="3" width="7" height="7" rx="1.75"/>',
  },
  {
    id: "modules-twin-slots",
    name: "Twin slots",
    caption: "Tall slots with one removable cartridge.",
    strength: "A stronger hardware-slot metaphor with a distinctive outline.",
    tradeoff: "Moves away from the single outer box toward separate bays.",
    body: '<rect x="3" y="4" width="7" height="16" rx="2"/><path d="M14 13v5a2 2 0 0 0 2 2h3a2 2 0 0 0 2-2v-5"/><rect x="14" y="3" width="7" height="7" rx="1.75"/>',
  },
  {
    id: "modules-inset",
    name: "Inset tile",
    caption: "A closed frame with the tile tucked inside.",
    strength: "The most contained, box-like mark; clear lower compartments.",
    tradeoff: "The inner tile is small, and can read as a window control.",
    body: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 12h18M12 12v9"/><rect x="14" y="5.5" width="4.5" height="4" rx="1"/>',
  },
  {
    id: "modules-separated",
    name: "Separated",
    caption: "Independent boxes, with one tile lifted out.",
    strength: "Very clear individual modules with balanced spacing.",
    tradeoff: "Reads more as an app grid and less as slots in a shared frame.",
    body: '<rect x="3" y="3" width="7" height="7" rx="1.75"/><rect x="3" y="14" width="7" height="7" rx="1.75"/><rect x="14" y="14" width="7" height="7" rx="1.75"/><rect x="15" y="2" width="7" height="7" rx="1.75"/>',
  },
];

// Match the shared brand renderer while keeping exploration out of app code.
export function studyIconSvg(icon, size = 20) {
  if (!Number.isInteger(size) || size < 12 || size > 96)
    throw Error("Unsupported icon size.");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-manager-icon="${icon.id}">${icon.body}</svg>`;
}
