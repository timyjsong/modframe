import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { version } from "./plugins/rail-entry/plugin.json";

const app = new App({ name: "Desktop Mods", version });
const element = (selector) => document.querySelector(selector);
const status = element("#pin-status") ?? element('[role="status"]');
function theme(context) {
  if (context?.theme) applyDocumentTheme(context.theme);
  if (context?.styles?.variables)
    applyHostStyleVariables(context.styles.variables);
}
app.onhostcontextchanged = theme;
async function call(name, args = {}) {
  const response = await app.callServerTool({ name, arguments: args });
  if (response.isError || !response.structuredContent)
    throw Error("Request failed");
  return response.structuredContent;
}

function prepareRailSettings(inChat) {
  const key = (chat) => JSON.stringify([chat.hostId ?? "local", chat.id]);
  const index = (items) => new Map(items.map((item) => [key(item), item]));
  let pins = new Map(),
    chats = new Map(),
    current,
    cursor,
    search = "",
    revision = 0;
  const row = (chat, buttonLabel, handler) => {
    const li = document.createElement("li"),
      label = document.createElement("span"),
      button = document.createElement("button");
    label.textContent = chat.title;
    if (chat.hostId) {
      const location = document.createElement("small");
      location.textContent = chat.hostId;
      label.append(document.createElement("br"), location);
    }
    button.textContent = buttonLabel;
    button.disabled = !handler;
    button.setAttribute("aria-label", buttonLabel + " " + chat.title);
    button.onclick = handler;
    li.append(label, button);
    return li;
  };
  function render() {
    element("#saved").hidden = inChat || pins.size === 0;
    element("#pins").replaceChildren(
      ...Array.from(pins.values(), (p) =>
        row(p, "Remove", (e) => change(p, false, e.currentTarget)),
      ),
    );
    element("#chats").replaceChildren(
      ...Array.from(chats.values(), (c) => {
        const saved = pins.has(key(c));
        return row(
          c,
          saved ? "Saved" : "Save",
          saved ? null : (e) => change(c, true, e.currentTarget),
        );
      }),
    );
    element("#more").hidden = !cursor;
    if (current) {
      const button = element("#save-current");
      element("#chat-name").textContent = current.title;
      button.textContent = pins.has(key(current))
        ? "Remove saved chat"
        : "Save this chat";
      button.hidden = false;
      button.onclick = (e) =>
        change(current, !pins.has(key(current)), e.currentTarget);
    }
  }
  async function change(chat, save, button) {
    button.disabled = true;
    try {
      const args = {
        id: chat.id,
        ...(chat.hostId ? { hostId: chat.hostId } : {}),
        ...(save && inChat && current ? { fromCurrentChat: true } : {}),
      };
      const result = await call(save ? "save_chat" : "remove_pin", args);
      pins = index(result.pins);
      render();
      status.textContent = save ? "Saved to Explore." : "Removed.";
    } catch {
      status.textContent = save
        ? "Could not save this chat. Reopen Rail Pins and try again."
        : "Could not remove this chat.";
    } finally {
      button.disabled = false;
    }
  }
  async function find(query, more = false) {
    const request = ++revision,
      next = more ? cursor : undefined;
    if (!more) {
      chats.clear();
      cursor = null;
      render();
    }
    status.textContent = "Finding chats…";
    element("#more").disabled = true;
    try {
      const page = await call("find_chats", {
        source: element("[name=source]").value,
        query,
        ...(next ? { cursor: next } : {}),
      });
      if (request !== revision) return;
      for (const chat of page.chats) chats.set(key(chat), chat);
      cursor = page.nextCursor;
      render();
      status.textContent = chats.size
        ? ""
        : element("[name=source]").value === "ssh"
          ? "No matching remote chats. Check your SSH connection in Codex."
          : "No matching local chats.";
    } catch {
      if (request === revision)
        status.textContent = "Could not load this chat catalog. Try again.";
    } finally {
      if (request === revision) element("#more").disabled = false;
    }
  }
  element("#picker form").onsubmit = (e) => {
    e.preventDefault();
    search = element("[name=query]").value.trim();
    void find(search);
  };
  element("#more").onclick = () => find(search, true);
  element("[name=source]").onchange = () =>
    element("#picker form").requestSubmit();
  async function picker() {
    element("#picker").hidden = false;
    const { pins: stored } = await call("list_pins");
    pins = index(stored);
    render();
    search = element("[name=query]").value.trim();
    await find(search);
  }
  if (inChat) {
    element("main").append(element("#rail-settings"));
    element("#rail-settings").hidden = false;
    element("#current").hidden = false;
    app.ontoolresult = async ({ isError, structuredContent }) => {
      current = isError ? null : structuredContent?.current;
      if (!current) {
        element("#save-current").hidden = true;
        element("#chat-name").textContent = "Choose the chat to save below.";
        await picker().catch(() => {
          status.textContent = "Could not load local chats.";
        });
        return;
      }
      element("#picker").hidden = true;
      pins = index(structuredContent.saved ? [current] : []);
      render();
    };
  }
  return async () => {
    if (!inChat) await picker();
  };
}

function prepareDashboard(views) {
  const dashboard = element("#dashboard"),
    dialog = element("#settings"),
    message = element("#dashboard-status");
  dashboard.hidden = false;
  element("#close-settings").onclick = () => dialog.close();
  function render(mods) {
    element("#mods").replaceChildren(
      ...mods.map((mod) => {
        const row = document.createElement("li"),
          info = document.createElement("div"),
          title = document.createElement("strong"),
          details = document.createElement("small"),
          actions = document.createElement("div"),
          toggle = document.createElement("input");
        title.textContent = mod.name;
        details.textContent = mod.description + " · v" + mod.version;
        info.append(title, details);
        actions.className = "mod-actions";
        toggle.type = "checkbox";
        toggle.setAttribute("role", "switch");
        toggle.setAttribute("aria-label", "Enable " + mod.name);
        toggle.checked = mod.enabled;
        toggle.onchange = async () => {
          toggle.disabled = true;
          try {
            const result = await call("set_mod_enabled", {
              id: mod.id,
              enabled: toggle.checked,
            });
            render(result.mods);
            element("#mods")
              .querySelector('[role=switch][data-mod="' + mod.id + '"]')
              ?.focus();
            message.textContent =
              mod.name +
              (mod.enabled ? " disabled." : " enabled.") +
              " Sidebar changes may appear on the next launch.";
          } catch {
            toggle.checked = mod.enabled;
            toggle.disabled = false;
            message.textContent = "Could not update " + mod.name + ".";
          }
        };
        toggle.dataset.mod = mod.id;
        actions.append(toggle);
        if (views.has(mod.id)) {
          const settings = document.createElement("button");
          settings.textContent = "Settings";
          settings.disabled = !mod.enabled;
          settings.setAttribute("aria-label", mod.name + " settings");
          settings.onclick = async () => {
            element("#settings-title").textContent = mod.name;
            for (const section of dialog.querySelectorAll(
              "[data-mod-settings]",
            ))
              section.hidden = section.dataset.modSettings !== mod.id;
            dialog.showModal();
            status.textContent = "";
            try {
              await views.get(mod.id)();
            } catch {
              status.textContent = "Could not load settings.";
            }
          };
          actions.append(settings);
        }
        row.append(info, actions);
        return row;
      }),
    );
  }
  return async () => {
    try {
      render((await call("list_mods")).mods);
    } catch {
      message.textContent = "Could not load installed mods.";
    }
  };
}

function preparePin() {
  const key = element("[data-pin]").dataset.pin;
  const button = element("button");
  let pending = false;
  async function open() {
    if (pending || document.visibilityState !== "visible") return;
    pending = true;
    button.hidden = false;
    status.textContent = "Opening chat…";
    try {
      const { id, hostId } = await call("resolve_pin", { key });
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
        throw Error("Invalid destination");
      if (document.visibilityState !== "visible") return;
      const url = new URL("codex://threads/" + id);
      if (hostId) url.searchParams.set("hostId", hostId);
      const response = await app.openLink({ url: url.href });
      if (response?.isError) throw Error();
      status.textContent = "If the chat hasn’t appeared, open it again.";
    } catch {
      status.textContent =
        "This chat could not be opened. Check that its pin is still enabled.";
    } finally {
      pending = false;
    }
  }
  button.onclick = open;
  return () => {
    document.addEventListener("visibilitychange", open);
    return open();
  };
}
const pinView = !!element("[data-pin]");
const inChat = !!element("main[data-current]");
const ready = pinView
  ? preparePin()
  : inChat
    ? prepareRailSettings(true)
    : prepareDashboard(new Map([["rail-pins", prepareRailSettings(false)]]));
app
  .connect()
  .then(async () => {
    theme(app.getHostContext());
    await ready?.();
  })
  .catch(() => {
    const message = pinView || inChat ? status : element("#dashboard-status");
    message.textContent = "Could not connect to Desktop Mods.";
  });
