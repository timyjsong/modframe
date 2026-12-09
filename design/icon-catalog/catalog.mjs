import { brandIcons, iconSvg } from "../../manager/ui/icons.mjs";

let chosen = brandIcons[0],
  size = 20,
  downloadUrl;
const byId = (id) => document.getElementById(id);
const controlLabels = {
  "refresh-cw": "Refresh",
  settings: "Settings",
  plus: "Install",
  ellipsis: "More",
  search: "Search",
  "chevron-down": "Expand",
  "chevron-left": "Back",
  activity: "Diagnostics",
  "grid-2x2": "Library",
};
byId("candidates").innerHTML = brandIcons
  .map(
    (icon, index) =>
      `<article class="candidate" data-candidate="${icon.id}"><button class="choice" data-choice="${icon.id}" aria-pressed="false"><span class="choice-top"><span class="choice-meta"><span class="eyebrow">0${index + 1}</span><span class="candidate-name">${icon.name}</span></span><span class="check" aria-hidden="true"></span></span><span class="hero-icon">${iconSvg(icon.id, 64)}</span><span class="candidate-description">${icon.caption}</span></button><div class="miniatures">${["dark", "light"].map((theme) => `<div class="mini ${theme}">${[16, 20, 24].map((size) => `<div class="sample">${iconSvg(icon.id, size)}<small>${size}</small></div>`).join("")}</div>`).join("")}</div></article>`,
  )
  .join("");
byId("controls").innerHTML = Object.entries(controlLabels)
  .map(
    ([id, label]) =>
      `<div class="control"><button title="${label}" aria-label="${label}">${iconSvg(id, 20)}</button><span>${label}</span></div>`,
  )
  .join("");
for (const el of document.querySelectorAll("[data-control]"))
  el.innerHTML = iconSvg(
    el.dataset.control,
    el.classList.contains("rail-button") ? 20 : 16,
  );
function render() {
  for (const button of document.querySelectorAll("[data-choice]")) {
    const selected = button.dataset.choice === chosen.id;
    button.setAttribute("aria-pressed", String(selected));
    button.closest("article").classList.toggle("selected", selected);
  }
  for (const button of document.querySelectorAll("[data-size]"))
    button.setAttribute(
      "aria-pressed",
      String(Number(button.dataset.size) === size),
    );
  byId("rail-brand").innerHTML = iconSvg(chosen.id, size);
  byId("direction-code").textContent =
    `DIRECTION 0${brandIcons.indexOf(chosen) + 1}`;
  for (const [id, value] of Object.entries({
    "direction-title": chosen.name,
    "direction-caption": chosen.caption,
    strength: chosen.strength,
    tradeoff: chosen.tradeoff,
  }))
    byId(id).textContent = value;
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(
    new Blob([iconSvg(chosen.id, 24)], { type: "image/svg+xml" }),
  );
  byId("download").href = downloadUrl;
  byId("download").download = `mod-manager-${chosen.id}.svg`;
}
for (const button of document.querySelectorAll("[data-choice]"))
  button.onclick = () => {
    chosen = brandIcons.find((icon) => icon.id === button.dataset.choice);
    render();
  };
for (const button of document.querySelectorAll("[data-size]"))
  button.onclick = () => {
    size = Number(button.dataset.size);
    render();
  };
for (const theme of ["dark", "light"])
  byId(theme).onclick = () => {
    document.documentElement.dataset.theme = theme;
    for (const name of ["dark", "light"])
      byId(name).setAttribute("aria-pressed", String(name === theme));
  };
render();
