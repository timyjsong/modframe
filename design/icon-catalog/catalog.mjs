import { brandIcons, iconSvg, managerIcon } from "../../manager/ui/icons.mjs";
import { moduleVariants, savedModuleIds, studyIconSvg } from "./modules.mjs";

const studies = {
  saved: {
    title: "Your saved options",
    icons: moduleVariants.filter((icon) => savedModuleIds.includes(icon.id)),
  },
  modules: { title: "All six variations", icons: moduleVariants },
  original: {
    title: "The original directions",
    icons: brandIcons
      .filter((icon) => ["modules", "dock", "link"].includes(icon.id))
      .map((icon, index) => ({ ...icon, number: index + 1 })),
  },
};
let candidates = studies.saved.icons,
  chosen = candidates.find((icon) => icon.id === managerIcon),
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
function renderCandidates() {
  byId("candidates").innerHTML = candidates
    .map(
      (icon) =>
        `<article class="candidate" data-candidate="${icon.id}"><button class="choice" data-choice="${icon.id}" aria-pressed="false"><span class="choice-top"><span class="choice-meta"><span class="eyebrow">0${icon.number}</span><span class="candidate-name">${icon.name}</span></span><span class="check" aria-hidden="true"></span></span><span class="hero-icon">${studyIconSvg(icon, 64)}</span><span class="candidate-description">${icon.caption}${icon.id === managerIcon ? '<span class="current-choice">Current choice</span>' : ""}</span></button><div class="miniatures">${["dark", "light"].map((theme) => `<div class="mini ${theme}">${[16, 20, 24].map((size) => `<div class="sample">${studyIconSvg(icon, size)}<small>${size}</small></div>`).join("")}</div>`).join("")}</div></article>`,
    )
    .join("");
}
renderCandidates();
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
  byId("rail-brand").innerHTML = studyIconSvg(chosen, size);
  byId("direction-code").textContent = `VARIANT 0${chosen.number}`;
  for (const [id, value] of Object.entries({
    "direction-title": chosen.name,
    "direction-caption": chosen.caption,
    strength: chosen.strength,
    tradeoff: chosen.tradeoff,
  }))
    byId(id).textContent = value;
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(
    new Blob([studyIconSvg(chosen, 24)], { type: "image/svg+xml" }),
  );
  byId("download").href = downloadUrl;
  byId("download").download = `mod-manager-${chosen.id}.svg`;
}
byId("candidates").onclick = (event) => {
  const button = event.target.closest("[data-choice]");
  if (!button) return;
  chosen = candidates.find((icon) => icon.id === button.dataset.choice);
  render();
};
for (const button of document.querySelectorAll("button[data-study]"))
  button.onclick = () => {
    const study = studies[button.dataset.study];
    candidates = study.icons;
    chosen =
      candidates.find((icon) => icon.id === managerIcon) ?? candidates[0];
    for (const item of document.querySelectorAll("button[data-study]"))
      item.setAttribute("aria-pressed", String(item === button));
    byId("study-title").textContent = study.title;
    byId("candidates").dataset.study = button.dataset.study;
    renderCandidates();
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
