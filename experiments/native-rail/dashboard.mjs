const byId = (id) => document.getElementById(id);
export function dashboard(call) {
  const dialog = byId("details"),
    search = byId("search");
  let mods = [],
    installedOnly = false,
    selected,
    configuring = false,
    busy = false;
  function open(mod, settings = false) {
    selected = mod.id;
    configuring = settings;
    byId("dialog-status").textContent = "";
    renderDetails(mod);
    dialog.showModal();
  }
  function renderDetails(mod) {
    byId("mod-name").textContent = mod.name + (configuring ? " settings" : "");
    byId("version").textContent = "Version " + mod.version;
    byId("description").textContent = mod.details;
    byId("description").hidden = configuring;
    byId("preferences").hidden = !configuring;
    byId("enabled").checked = mod.enabled;
    byId("enabled-label").textContent = "Enable " + mod.name;
    byId("chat-action-setting").hidden =
      typeof mod.showChatAction !== "boolean";
    byId("chat-action").checked = mod.showChatAction;
    byId("settings").hidden = !mod.installed || configuring;
    byId("settings").onclick = () => {
      configuring = true;
      renderDetails(mod);
    };
    const install = byId("install");
    install.hidden = configuring;
    install.classList.toggle("primary", !mod.installed);
    install.textContent = mod.installed ? "Uninstall" : "Install";
    install.onclick = () => installMod(mod);
  }
  function installMod(mod) {
    return change(
      "set_mod_installed",
      { id: mod.id, installed: !mod.installed },
      mod.name + (mod.installed ? " uninstalled." : " installed."),
    );
  }
  function row(mod) {
    const li = document.createElement("li"),
      details = document.createElement("button"),
      action = document.createElement("button");
    details.className = "entry";
    details.setAttribute("aria-label", "View " + mod.name + " details");
    details.append(byId("rail-icon").content.cloneNode(true));
    const text = document.createElement("span"),
      name = document.createElement("span"),
      desc = document.createElement("small");
    text.className = "text";
    name.className = "name";
    name.textContent = mod.name;
    desc.textContent = mod.description;
    text.append(name, desc);
    details.append(text);
    details.onclick = () => open(mod);
    action.className = "row-action";
    action.textContent = mod.installed ? "⋯" : "+";
    action.setAttribute(
      "aria-label",
      (mod.installed ? "Manage " : "Install ") + mod.name,
    );
    action.onclick = () => (mod.installed ? open(mod) : installMod(mod));
    li.append(details, action);
    return li;
  }
  function render() {
    byId("library").setAttribute("aria-pressed", String(!installedOnly));
    byId("installed").setAttribute("aria-pressed", String(installedOnly));
    byId("heading").textContent = installedOnly
      ? "Installed mods"
      : "Available mods";
    const q = search.value.trim().toLowerCase();
    const visible = mods.filter(
      (m) =>
        (!installedOnly || m.installed) &&
        (m.name + " " + m.description).toLowerCase().includes(q),
    );
    byId("mods").replaceChildren(...visible.map(row));
    byId("empty").hidden = visible.length > 0;
    byId("empty").textContent = q
      ? "No matching mods."
      : "You haven’t installed any mods yet.";
    if (dialog.open) renderDetails(mods.find((m) => m.id === selected));
  }
  async function change(tool, args, message) {
    if (busy) return;
    busy = true;
    const status = byId(dialog.open ? "dialog-status" : "dashboard-status");
    const focus = document.activeElement;
    const controls = [...document.querySelectorAll("input,button")];
    controls.forEach((el) => (el.disabled = true));
    try {
      mods = (await call(tool, args)).mods;
      status.textContent = message;
    } catch {
      status.textContent = "Could not save this change. Try again.";
    } finally {
      controls.forEach((el) => (el.disabled = false));
      busy = false;
      render();
      if (focus?.isConnected && !focus.hidden) focus.focus();
      else byId("mods").querySelector(".entry")?.focus();
    }
  }
  byId("installed").onclick = () => {
    installedOnly = true;
    render();
  };
  byId("library").onclick = () => {
    installedOnly = false;
    render();
  };
  byId("close").onclick = () => dialog.close();
  byId("enabled").onchange = (e) =>
    change(
      "set_mod_enabled",
      { id: selected, enabled: e.target.checked },
      "Settings saved.",
    );
  byId("chat-action").onchange = (e) =>
    change(
      "set_rail_chat_action",
      { show: e.target.checked },
      "Settings saved.",
    );
  search.oninput = render;
  return async () => {
    mods = (await call("list_mods")).mods;
    render();
  };
}
