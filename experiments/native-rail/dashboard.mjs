const byId = (id) => document.getElementById(id);

export function dashboard(call) {
  let catalog = [],
    exploring = false,
    selected,
    configuring = false,
    pending = false;
  const dialog = byId("details");
  function button(text, action, label) {
    const el = document.createElement("button");
    el.textContent = text;
    if (label) el.setAttribute("aria-label", label);
    el.onclick = action;
    return el;
  }
  function open(mod, settings = false) {
    selected = mod.id;
    configuring = settings;
    byId("dialog-status").textContent = "";
    renderDialog(mod);
    dialog.showModal();
  }
  function renderDialog(mod) {
    byId("mod-name").textContent = mod.name + (configuring ? " settings" : "");
    byId("version").textContent = "Version " + mod.version;
    byId("description").hidden = configuring;
    byId("description").textContent = mod.details;
    byId("chat-setting").hidden = !(
      configuring &&
      mod.installed &&
      mod.id === "rail-pins"
    );
    byId("chat-action").checked = mod.showChatAction === true;
    byId("install").hidden = configuring;
    byId("install").textContent = mod.installed ? "Uninstall" : "Install";
    byId("install").onclick = () =>
      change(
        "set_mod_installed",
        { id: mod.id, installed: !mod.installed },
        mod.name + (mod.installed ? " uninstalled." : " installed."),
      );
  }
  function render() {
    byId("installed").setAttribute("aria-pressed", String(!exploring));
    byId("explore").setAttribute("aria-pressed", String(exploring));
    byId("heading").textContent = exploring ? "Explore mods" : "Installed mods";
    const visible = catalog.filter((mod) => exploring || mod.installed);
    byId("empty").hidden = visible.length > 0;
    byId("mods").replaceChildren(
      ...visible.map((mod) => {
        const item = document.createElement("li"),
          summary = document.createElement("div");
        summary.className = "summary";
        const name = button(mod.name, () => open(mod));
        name.className = "name";
        const description = document.createElement("small");
        description.textContent = mod.description;
        summary.append(name, description);
        const actions = document.createElement("div");
        actions.className = "actions";
        if (exploring) {
          const detail = button(
            mod.installed ? "Installed" : "View details",
            () => open(mod),
            "View " + mod.name + " details",
          );
          detail.className = "action";
          actions.append(detail);
        } else {
          if (mod.id === "rail-pins")
            actions.append(
              button("Settings", () => open(mod, true), mod.name + " settings"),
            );
          const toggle = document.createElement("input");
          toggle.type = "checkbox";
          toggle.setAttribute("role", "switch");
          toggle.checked = mod.enabled;
          toggle.setAttribute("aria-label", "Enable " + mod.name);
          toggle.onchange = () =>
            change(
              "set_mod_enabled",
              { id: mod.id, enabled: toggle.checked },
              mod.name + (toggle.checked ? " enabled." : " disabled."),
            );
          actions.append(toggle);
        }
        item.append(summary, actions);
        return item;
      }),
    );
    if (dialog.open) renderDialog(catalog.find((mod) => mod.id === selected));
  }
  async function change(tool, args, message) {
    if (pending) return;
    pending = true;
    const outlet = dialog.open
      ? byId("dialog-status")
      : byId("dashboard-status");
    const focused = document.activeElement?.getAttribute("aria-label");
    const controls = [...document.querySelectorAll("button,input")];
    controls.forEach((el) => (el.disabled = true));
    try {
      catalog = (await call(tool, args)).mods;
      outlet.textContent = message;
    } catch {
      outlet.textContent = "Could not save this change. Try again.";
    } finally {
      pending = false;
      controls.forEach((el) => (el.disabled = false));
      render();
      if (focused && !dialog.open)
        [...byId("mods").querySelectorAll("[aria-label]")]
          .find((el) => el.getAttribute("aria-label") === focused)
          ?.focus();
    }
  }
  function browse(value) {
    exploring = value;
    byId("dashboard-status").textContent = "";
    render();
  }
  byId("installed").onclick = () => browse(false);
  byId("explore").onclick = () => browse(true);
  byId("close").onclick = () => dialog.close();
  byId("chat-action").onchange = (e) =>
    change(
      "set_rail_chat_action",
      { show: e.target.checked },
      "Settings saved.",
    );
  return async () => {
    catalog = (await call("list_mods")).mods;
    render();
  };
}
