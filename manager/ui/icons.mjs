import { controlIcons } from "./control-icons.mjs";

// Original Modframe artwork. Earlier directions remain available in the
// design catalog; Connected slots follows the user's joined-box reference.
export const brandIcons = [
  {
    id: "modules",
    name: "Modules",
    caption: "A familiar grid with one independent piece.",
    strength: "Quiet and clear beside native rail icons.",
    tradeoff: "Closest to a general app-library symbol.",
    body: '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/><path d="M3 12h9v8M12 12V4"/><rect x="15" y="3" width="6" height="6" rx="1.5"/>',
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
    id: "modules-connected",
    name: "Connected slots",
    caption: "Three joined boxes and one lifted tile.",
    strength: "A continuous frame with three clear compartments.",
    tradeoff: "The shared borders make the frame denser at small sizes.",
    body: '<path d="M10 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5h-7V7Z"/><path d="M3 14h7v7"/><rect x="14" y="3" width="7" height="7" rx="1.75"/>',
  },
  {
    id: "dock",
    name: "Dock",
    caption: "A removable module seated in its platform.",
    strength: "The strongest platform-and-mod metaphor.",
    tradeoff: "Can suggest a tray or an import action.",
    body: '<path d="M5 10H4a1 1 0 0 0-1 1v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a1 1 0 0 0-1-1h-1"/><rect x="8" y="3" width="8" height="11" rx="2"/><path d="M8 18h8"/>',
  },
  {
    id: "link",
    name: "Link",
    caption: "Independent pieces with a shared connection.",
    strength: "Distinctive silhouette with a little more motion.",
    tradeoff: "Less literal; may suggest sharing or a link.",
    body: '<path d="M9 4H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h3M15 4h3a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-3"/><rect x="8" y="8" width="8" height="8" rx="2"/>',
  },
];

export const managerIcon = "modules-connected";

export function iconSvg(name, size = 16) {
  const brand = brandIcons.find((icon) => icon.id === name);
  const body = brand?.body ?? controlIcons[name];
  if (!body || !Number.isInteger(size) || size < 12 || size > 96)
    throw Error("Unknown icon or unsupported size.");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${brand ? 1.8 : 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-manager-icon="${name}">${body}</svg>`;
}

export function renderIcons(root) {
  for (const element of root.querySelectorAll("[data-icon]"))
    element.innerHTML = iconSvg(
      element.dataset.icon,
      Number(element.dataset.iconSize || 16),
    );
  for (const template of root.querySelectorAll("template"))
    renderIcons(template.content);
}
