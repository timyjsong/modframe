import { renderIcons } from "./icons.mjs";

export function dashboard(call, { openLink } = {}) {
  renderIcons(document);
  let nativeNavigate = null,
    applyingNavigation = false,
    detailsOpen = false;
  const subscribers = new Set();
  const publish = () => {
    for (const listener of subscribers) listener();
  };
  const byId = (id) => document.getElementById(id);
  const details = byId("details");
  byId("library").prepend(byId("mod-icon").content.cloneNode(true));
  byId("diagnostics").prepend(byId("diagnostics-icon").content.cloneNode(true));
  byId("installed-search-toggle").append(
    byId("search-icon").content.cloneNode(true),
  );
  byId("installed-search-field").prepend(
    byId("search-icon").content.cloneNode(true),
  );
  let state,
    selected,
    tab = "library",
    configuring = false,
    opener = ".entry",
    busy = false,
    stale = false,
    importToken,
    importCancelled = false;
  function restoreFocus() {
    const row = [
      ...byId(opener === ".installed-mod" ? "installed-mods" : "mods").children,
    ].find((row) => row.dataset.modId === selected);
    const target = row?.querySelector(opener) ?? byId(tab);
    if (target.getClientRects().length) target.focus();
    else byId("sidebar-toggle").focus();
    byId("installed-mods")
      .querySelectorAll("button")
      .forEach((button) => button.setAttribute("aria-expanded", "false"));
  }
  function closeDetails() {
    if (nativeNavigate && !applyingNavigation)
      return nativeNavigate({ page: tab });
    detailsOpen = false;
    render();
    restoreFocus();
  }
  const statuses = {
    available: "Available",
    active: "Active",
    disabled: "Disabled",
    blocked: "Unavailable",
    error: "Needs attention",
    starting: "Starting",
  };
  function field(key, schema, value) {
    const label = document.createElement("label");
    label.className = "setting";
    const title = document.createElement("span");
    title.textContent = schema.label;
    const input = document.createElement(
      schema.type === "select" ? "select" : "input",
    );
    input.name = key;
    input.setAttribute("aria-label", schema.label);
    if (schema.type === "select") {
      for (const option of schema.options)
        input.add(new Option(option, option));
      input.value = value;
    } else if (schema.type === "boolean") {
      input.type = "checkbox";
      input.setAttribute("role", "switch");
      input.checked = value;
    } else {
      input.type = schema.type === "number" ? "number" : "text";
      input.value = value;
      if (schema.type === "number") input.step = "any";
      for (const bound of ["min", "max", "maxLength"])
        if (schema[bound] !== undefined) input[bound] = schema[bound];
    }
    label.append(title, input);
    if (schema.description) {
      const hint = document.createElement("small");
      hint.textContent = schema.description;
      label.append(hint);
    }
    return label;
  }
  function renderDetails() {
    const mod = state.mods.find((item) => item.id === selected);
    if (!mod) {
      closeDetails();
      return;
    }
    byId("mod-name").textContent = mod.name + (configuring ? " settings" : "");
    byId("version").textContent =
      `Version ${mod.version} · ${statuses[mod.status]}`;
    byId("description").textContent = mod.details ?? mod.description;
    byId("description").hidden = configuring;
    const metadata = byId("package-metadata");
    metadata.hidden = configuring;
    metadata.replaceChildren();
    function provenance(label, author, source) {
      const line = document.createElement("span");
      line.append(`${label}${author ? `By ${author}` : "Author not provided"}`);
      if (source) {
        const link = document.createElement("a");
        link.textContent = "Source";
        link.href = source;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        if (openLink)
          link.onclick = (event) => {
            event.preventDefault();
            Promise.resolve(openLink(source)).catch(() => {
              byId("dialog-status").textContent =
                "Could not open the source link.";
            });
          };
        line.append(" · ", link);
      }
      metadata.append(line, document.createElement("br"));
    }
    provenance("", mod.author, mod.source);
    if (mod.updateAvailable)
      provenance(
        `Available ${mod.availableVersion}: `,
        mod.availableAuthor,
        mod.availableSource,
      );
    const notes = mod.updateAvailable
      ? mod.availableReleaseNotes
      : mod.releaseNotes;
    byId("release-notes-section").hidden = configuring || !notes;
    byId("release-notes-title").textContent = mod.updateAvailable
      ? `What's new in ${mod.availableVersion}`
      : "Release notes";
    byId("release-notes").textContent = notes ?? "";
    const hostBlocked =
      mod.status === "blocked" &&
      state.hostHealth?.affectedMods.includes(mod.id);
    byId("mod-warning").textContent = hostBlocked
      ? `${state.hostHealth.detail} ${state.hostHealth.nextAction}`
      : mod.error || mod.unavailable || mod.rollbackError || "";
    byId("preferences").hidden = !configuring;
    byId("enabled").checked = mod.enabled;
    byId("enabled").setAttribute("aria-label", "Enable " + mod.name);
    byId("fields").replaceChildren(
      ...Object.entries(mod.settingsSchema).map(([key, schema]) =>
        field(key, schema, mod.settings[key]),
      ),
    );
    byId("save-settings").hidden = !Object.keys(mod.settingsSchema).length;
    byId("no-settings").hidden = !!Object.keys(mod.settingsSchema).length;
    byId("settings").hidden = !mod.installed || configuring;
    const install = byId("install");
    install.hidden = configuring;
    install.textContent = mod.installed ? "Uninstall" : "Install";
    install.classList.toggle("primary", !mod.installed);
    byId("update").hidden = configuring || !mod.updateAvailable;
    byId("update").textContent =
      "Update to " + (mod.availableVersion ?? "latest");
    byId("rollback").hidden = configuring || !mod.rollbackVersion;
    byId("rollback").textContent =
      "Roll back to " + (mod.rollbackVersion ?? "previous version");
    byId("retry").hidden =
      !mod.installed ||
      !mod.enabled ||
      !["error", "blocked"].includes(mod.status) ||
      hostBlocked;
    byId("retained-data").hidden = !mod.installed || configuring;
    byId("trust-note").hidden =
      (mod.installed && !mod.updateAvailable) || configuring;
  }
  function open(id, settings = false, source = ".entry") {
    if (nativeNavigate && !applyingNavigation)
      return nativeNavigate({ page: tab, mod: id, settings });
    selected = id;
    configuring = settings;
    opener = source;
    byId("dialog-status").textContent = "";
    detailsOpen = true;
    render();
    byId("mod-name").focus();
    byId("installed-mods")
      .querySelectorAll("button")
      .forEach((button) =>
        button.setAttribute(
          "aria-expanded",
          String(button.parentElement.dataset.modId === id),
        ),
      );
  }
  function render() {
    for (const name of [
      "library",
      "installed",
      "diagnostics",
      "manager-settings",
    ])
      byId(name).setAttribute("aria-pressed", String(tab === name));
    byId("catalog").hidden = !["library", "installed"].includes(tab);
    byId("page-title").textContent = {
      library: "Mods",
      installed: "Installed mods",
      diagnostics: "Diagnostics",
      "manager-settings": "Manager settings",
    }[tab];
    byId("page-description").textContent = {
      library: "Browse and manage mods from your local library.",
      installed: "Manage the mods you've installed.",
      diagnostics: "Check the host connection and mod health.",
      "manager-settings": "Manage this installation of Mod Manager.",
    }[tab];
    const installedQuery = byId("installed-search").value.trim().toLowerCase();
    byId("installed-mods").replaceChildren(
      ...state.mods
        .filter(
          (mod) =>
            mod.installed && mod.name.toLowerCase().includes(installedQuery),
        )
        .map((mod) => {
          const li = document.createElement("li");
          li.dataset.modId = mod.id;
          const button = document.createElement("button");
          button.className = "installed-mod";
          button.setAttribute("aria-label", "Open " + mod.name + " details");
          button.setAttribute(
            "aria-expanded",
            String(detailsOpen && selected === mod.id),
          );
          button.title = mod.name + " · " + statuses[mod.status];
          button.append(byId("mod-icon").content.cloneNode(true));
          const name = document.createElement("span");
          name.className = "installed-name";
          name.textContent = mod.name;
          button.append(name);
          button.onclick = () => open(mod.id, false, ".installed-mod");
          li.append(button);
          return li;
        }),
    );
    byId("installed-empty").hidden =
      byId("installed-mods").childElementCount > 0;
    byId("installed-empty").textContent = installedQuery
      ? "No matching installed mods."
      : "No mods installed yet.";
    byId("search").closest("label").hidden = byId("catalog").hidden;
    byId("doctor").hidden = tab !== "diagnostics";
    byId("manager-settings-panel").hidden = tab !== "manager-settings";
    byId("manager-version").textContent = `Mod Manager ${state.version}`;
    byId("import-mod").hidden = !["library", "installed"].includes(tab);
    byId("remove-manager").disabled = !state.canUninstallManager;
    byId("uninstall-unavailable").hidden = !!state.canUninstallManager;
    byId("heading").textContent =
      tab === "installed" ? "Installed mods" : "Available mods";
    byId("heading").hidden = tab === "installed";
    const query = byId("search").value.trim().toLowerCase();
    const visible = state.mods.filter(
      (mod) =>
        (tab !== "installed" || mod.installed) &&
        (mod.name + " " + mod.description).toLowerCase().includes(query),
    );
    byId("mods").replaceChildren(
      ...visible.map((mod) => {
        const li = document.createElement("li");
        li.dataset.modId = mod.id;
        const entry = document.createElement("button");
        entry.className = "entry";
        entry.setAttribute("aria-label", "View " + mod.name + " details");
        entry.append(byId("mod-icon").content.cloneNode(true));
        const text = document.createElement("span");
        text.className = "text";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = mod.name;
        const description = document.createElement("small");
        description.className = "mod-description";
        description.textContent = mod.description;
        entry.title =
          mod.name + " · " + statuses[mod.status] + "\n" + mod.description;
        const status = document.createElement("small");
        status.className = "mod-status";
        status.dataset.status = mod.status;
        status.textContent =
          statuses[mod.status] +
          (mod.updateAvailable ? " · Update available" : "");
        status.hidden =
          ["available", "active"].includes(mod.status) && !mod.updateAvailable;
        text.append(name, description, status);
        entry.append(text);
        entry.onclick = () => open(mod.id);
        const action = document.createElement("button");
        action.className = "row-action";
        action.append(
          byId(mod.installed ? "more-icon" : "add-icon").content.cloneNode(
            true,
          ),
        );
        action.setAttribute(
          "aria-label",
          (mod.installed ? "Manage " : "Install ") + mod.name,
        );
        action.title = action.getAttribute("aria-label");
        action.onclick = () => open(mod.id, mod.installed, ".row-action");
        li.append(entry, action);
        return li;
      }),
    );
    byId("empty").hidden = !!visible.length;
    byId("empty").textContent = query
      ? "No matching mods."
      : tab === "installed"
        ? "You haven’t installed any mods yet."
        : "Your local library is empty. Add a mod package, then refresh.";
    renderHealth();
    byId("doctor-summary").textContent =
      `Mod Manager ${state.version} · Mod API ${state.apiVersion}`;
    byId("capabilities").textContent = state.capabilities.length
      ? state.capabilities.join(", ")
      : "Plugin backend available. Main-app UI integration is not connected.";
    byId("issues").replaceChildren(
      ...[
        ...state.issues,
        ...state.mods
          .filter((mod) => mod.error)
          .map((mod) => ({ id: mod.id, message: mod.error })),
      ].map((issue) => {
        const p = document.createElement("p");
        p.textContent = `${issue.id}: ${issue.message}`;
        return p;
      }),
    );
    byId("healthy").hidden = byId("issues").childElementCount > 0;
    document.documentElement.dataset.managerReady = "true";
    if (detailsOpen) renderDetails();
    details.hidden = !detailsOpen;
    document.querySelector("main > header").hidden = detailsOpen;
    if (detailsOpen)
      for (const id of [
        "catalog",
        "doctor",
        "manager-settings-panel",
        "health-notice",
        "dashboard-status",
      ])
        byId(id).hidden = true;
    else byId("dashboard-status").hidden = false;
    publish();
  }
  function renderHealth() {
    const health = state.hostHealth;
    byId("host-health").hidden = !health;
    if (health) {
      byId("host-title").textContent = health.title;
      byId("host-detail").textContent = health.detail;
      byId("host-action").textContent = health.nextAction;
      byId("host-action").hidden = !health.nextAction;
      byId("host-build").textContent = health.testedAppVersion
        ? `Tested ChatGPT Windows build: ${health.testedAppVersion}`
        : "";
      byId("host-build").hidden = !health.testedAppVersion;
      const affected = state.mods
        .filter((mod) => health.affectedMods.includes(mod.id))
        .map((mod) => mod.name);
      byId("host-affected").textContent = affected.length
        ? `Affected enabled mods: ${affected.join(", ")}.`
        : "";
      byId("host-affected").hidden = !affected.length;
    }
    byId("host-health").hidden = stale || !health;
    byId("capabilities").hidden = stale;
    byId("healthy").textContent = stale
      ? "Current mod health could not be checked. The mod list shows the last known state."
      : "No mod errors detected.";
    const showNotice =
      stale ||
      (health?.affectedMods.length > 0 &&
        ["library", "installed"].includes(tab));
    byId("health-notice").hidden = !showNotice;
    byId("health-title").textContent = stale
      ? "Status could not be refreshed"
      : (health?.title ?? "");
    byId("health-detail").textContent = stale
      ? "The information below is the last known state. Try Refresh to check again."
      : (health?.detail ?? "");
    byId("view-diagnostics").hidden = tab === "diagnostics";
  }
  async function change(tool, args, success) {
    if (busy) return;
    busy = true;
    if (["refresh_library", "list_mods"].includes(tool))
      byId("refresh").setAttribute("aria-busy", "true");
    const output = byId(detailsOpen ? "dialog-status" : "dashboard-status");
    const focus = document.activeElement;
    document.querySelectorAll("button,input,select").forEach((el) => {
      el.disabled = true;
    });
    try {
      state = await call(tool, args);
      stale = false;
      render();
      output.textContent = success;
    } catch (error) {
      try {
        state = await call("list_mods");
        stale = false;
      } catch {
        stale = true;
      }
      render();
      output.textContent = error.message;
    } finally {
      busy = false;
      byId("refresh").setAttribute("aria-busy", "false");
      document.querySelectorAll("button,input,select").forEach((el) => {
        el.disabled = false;
      });
      byId("remove-manager").disabled = !state.canUninstallManager;
      if (focus?.isConnected && !focus.hidden) focus.focus();
    }
  }
  function navigate(name, focusHeading = false) {
    if (nativeNavigate && !applyingNavigation)
      return nativeNavigate({ page: name });
    detailsOpen = false;
    tab = name;
    byId("dashboard-status").textContent = "";
    render();
    const narrow = matchMedia("(max-width: 800px)").matches;
    if (narrow) {
      document.querySelector(".sidebar").classList.remove("expanded");
      byId("sidebar-toggle").setAttribute("aria-expanded", "false");
    }
    if (narrow || focusHeading) {
      byId("page-title").setAttribute("tabindex", "-1");
      byId("page-title").focus();
    }
  }
  byId("view-diagnostics").onclick = () => navigate("diagnostics", true);
  for (const name of [
    "library",
    "installed",
    "diagnostics",
    "manager-settings",
  ])
    byId(name).onclick = () => navigate(name);
  byId("search").oninput = render;
  function toggleInstalledSearch(visible) {
    byId("installed-search-field").hidden = !visible;
    byId("installed-search-toggle").setAttribute(
      "aria-expanded",
      String(visible),
    );
    if (visible) {
      document.querySelector(".sidebar").classList.add("expanded");
      byId("sidebar-toggle").setAttribute("aria-expanded", "true");
      byId("installed-search").focus();
    } else {
      byId("installed-search").value = "";
      render();
      byId("installed-search-toggle").focus();
    }
  }
  byId("installed-search-toggle").onclick = () =>
    toggleInstalledSearch(byId("installed-search-field").hidden);
  byId("installed-search").oninput = render;
  byId("installed-search").onkeydown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      toggleInstalledSearch(false);
    }
  };
  byId("sidebar-toggle").onclick = () => {
    const expanded =
      byId("sidebar-toggle").getAttribute("aria-expanded") !== "true";
    byId("sidebar-toggle").setAttribute("aria-expanded", String(expanded));
    document.querySelector(".sidebar").classList.toggle("expanded", expanded);
  };
  const removal = byId("confirm-removal");
  byId("remove-manager").onclick = () => removal.showModal();
  byId("cancel-removal").onclick = () => removal.close();
  byId("confirm-remove-manager").onclick = async () => {
    if (busy) return;
    busy = true;
    byId("confirm-remove-manager").disabled = true;
    byId("cancel-removal").disabled = true;
    try {
      await call("uninstall_manager", { confirmRemoval: true });
      removal.close();
      byId("workspace").hidden = true;
      document.body.append(byId("removal-result"));
      byId("removal-result").hidden = false;
      byId("removal-result").textContent =
        "Uninstall requested. Mod Manager is stopping. Quit and reopen ChatGPT normally to finish removal and refresh Explore.";
    } catch (error) {
      byId("removal-error").textContent = error.message;
      busy = false;
      byId("confirm-remove-manager").disabled = false;
      byId("cancel-removal").disabled = false;
    }
  };
  removal.addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  byId("close").onclick = () => closeDetails();

  byId("settings").onclick = () => open(selected, true);
  byId("import-mod").onclick = () => byId("import-folder").click();
  byId("cancel-import").onclick = () => {
    importCancelled = true;
  };
  byId("import-folder").onchange = async () => {
    if (busy) return;
    const files = [...byId("import-folder").files];
    byId("import-folder").value = "";
    if (!files.length) return;
    busy = true;
    importCancelled = false;
    const output = byId("dashboard-status");
    const controls = [...document.querySelectorAll("button,input,select")];
    const disabled = controls.map((control) => control.disabled);
    controls.forEach((control) => {
      control.disabled = true;
    });
    byId("cancel-import").hidden = false;
    byId("cancel-import").disabled = false;
    let importedId;
    try {
      if (
        files.length > 256 ||
        files.reduce((sum, file) => sum + file.size, 0) > 16 * 1024 * 1024
      )
        throw Error(
          "Choose a bundled mod folder with at most 256 files and 16 MiB.",
        );
      const paths = files.map((file) =>
        file.webkitRelativePath.split("/").slice(1).join("/"),
      );
      if (!paths.includes("mod.json"))
        throw Error("Choose the folder containing mod.json.");
      output.textContent = "Importing mod…";
      const transfer = await call("begin_mod_import", {
        files: files.map((file, index) => ({
          path: paths[index],
          size: file.size,
        })),
      });
      importToken = transfer.token;
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        for (
          let offset = 0;
          offset < file.size;
          offset += transfer.chunkBytes
        ) {
          if (importCancelled)
            throw Error("Import canceled. No package was installed.");
          const bytes = new Uint8Array(
            await file
              .slice(offset, offset + transfer.chunkBytes)
              .arrayBuffer(),
          );
          let binary = "";
          for (let i = 0; i < bytes.length; i += 8192)
            binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
          await call("write_mod_import", {
            token: importToken,
            path: paths[index],
            offset,
            data: btoa(binary),
          });
        }
        output.textContent = `Importing mod… ${index + 1} of ${files.length} files`;
      }
      if (importCancelled)
        throw Error("Import canceled. No package was installed.");
      state = await call("finish_mod_import", { token: importToken });
      importToken = undefined;
      importedId = state.importedId;
      stale = false;
      render();
      output.textContent =
        "Imported to Library. Review the mod before installing.";
    } catch (error) {
      output.textContent = error.message;
    } finally {
      if (importToken)
        await call("cancel_mod_import", { token: importToken }).catch(() => {});
      importToken = undefined;
      busy = false;
      controls.forEach((control, index) => {
        control.disabled = disabled[index];
      });
      byId("cancel-import").hidden = true;
    }
    if (importedId) open(importedId);
  };
  byId("refresh").onclick = () =>
    tab === "diagnostics"
      ? change("list_mods", {}, "Status refreshed.")
      : change("refresh_library", {}, "Library refreshed.");
  byId("install").onclick = () => {
    const installed = state.mods.find((mod) => mod.id === selected).installed;
    return change(
      installed ? "uninstall_mod" : "install_mod",
      { id: selected },
      installed
        ? "Uninstalled. Settings and data are retained."
        : "Installed. See its status above.",
    );
  };
  byId("update").onclick = () =>
    change("install_mod", { id: selected }, "Mod package updated.");
  byId("rollback").onclick = () =>
    change(
      "rollback_mod",
      { id: selected },
      "Previous package restored. Current data retained.",
    );
  byId("retry").onclick = () =>
    change(
      "set_mod_enabled",
      { id: selected, enabled: true },
      "Activation retried.",
    );
  byId("enabled").onchange = () =>
    change(
      "set_mod_enabled",
      { id: selected, enabled: byId("enabled").checked },
      "Preference saved.",
    );
  byId("settings-form").onsubmit = (event) => {
    event.preventDefault();
    const mod = state.mods.find((item) => item.id === selected),
      settings = {};
    for (const [key, schema] of Object.entries(mod.settingsSchema)) {
      const input = byId("fields").querySelector(`[name="${key}"]`);
      settings[key] =
        schema.type === "boolean"
          ? input.checked
          : schema.type === "number"
            ? input.valueAsNumber
            : input.value;
    }
    return change(
      "set_mod_settings",
      { id: selected, settings },
      "Settings saved.",
    );
  };
  return {
    dispose() {
      importCancelled = true;
      if (importToken)
        void call("cancel_mod_import", { token: importToken }).catch(() => {});
    },
    model: () => ({
      installed: (state?.mods ?? [])
        .filter((mod) => mod.installed)
        .map(({ id, name }) => ({ id, name })),
    }),
    subscribe(listener) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    connectNavigation(handler) {
      nativeNavigate = handler;
      document.documentElement.toggleAttribute(
        "data-native-navigation",
        !!handler,
      );
    },
    navigate(value) {
      if (
        !state ||
        !["library", "installed", "diagnostics", "manager-settings"].includes(
          value.page,
        )
      )
        return;
      if (
        tab === value.page &&
        detailsOpen === !!value.mod &&
        (!value.mod ||
          (selected === value.mod && configuring === !!value.settings))
      )
        return;
      const restore =
        detailsOpen && !value.mod && details.contains(document.activeElement);
      applyingNavigation = true;
      try {
        navigate(value.page);
        if (value.mod && state.mods.some((mod) => mod.id === value.mod))
          open(value.mod, !!value.settings);
        if (restore) restoreFocus();
      } finally {
        applyingNavigation = false;
      }
    },
    load: async () => {
      state = await call("list_mods");
      render();
    },
  };
}
