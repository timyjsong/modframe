import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { version } from "./plugins/rail-entry/plugin.json";

const app = new App({ name: "Desktop Mods", version });
const element = (selector) => document.querySelector(selector);
const status = element('[role="status"]');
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

function prepareManager() {
  const inChat = !!element("main[data-current]");
  let pins = new Map(),
    chats = new Map(),
    current,
    cursor,
    search = "",
    revision = 0;
  const row = (title, buttonLabel, handler) => {
    const li = document.createElement("li"),
      label = document.createElement("span"),
      button = document.createElement("button");
    label.textContent = title;
    button.textContent = buttonLabel;
    button.disabled = !handler;
    button.setAttribute("aria-label", buttonLabel + " " + title);
    button.onclick = handler;
    li.append(label, button);
    return li;
  };
  function render() {
    element("#saved").hidden = inChat || pins.size === 0;
    element("#pins").replaceChildren(
      ...Array.from(pins.values(), (p) =>
        row(p.title, "Remove", (e) => change(p, false, e.currentTarget)),
      ),
    );
    element("#chats").replaceChildren(
      ...Array.from(chats.values(), (c) => {
        const saved = pins.has(c.id);
        return row(
          c.title,
          saved ? "Saved" : "Save",
          saved ? null : (e) => change(c, true, e.currentTarget),
        );
      }),
    );
    element("#more").hidden = !cursor;
    if (current) {
      const button = element("#save-current");
      element("#chat-name").textContent = current.title;
      button.textContent = pins.has(current.id)
        ? "Remove saved chat"
        : "Save this chat";
      button.hidden = false;
      button.onclick = (e) =>
        change(current, !pins.has(current.id), e.currentTarget);
    }
  }
  async function change(chat, save, button) {
    button.disabled = true;
    try {
      const args =
        save && inChat && current
          ? { id: chat.id, fromCurrentChat: true }
          : { id: chat.id };
      const result = await call(save ? "save_chat" : "remove_pin", args);
      pins = new Map(result.pins.map((pin) => [pin.id, pin]));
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
        query,
        ...(next ? { cursor: next } : {}),
      });
      if (request !== revision) return;
      for (const chat of page.chats) chats.set(chat.id, chat);
      cursor = page.nextCursor;
      render();
      status.textContent = chats.size ? "" : "No matching local chats.";
    } catch {
      if (request === revision)
        status.textContent = "Could not load local chats. Try searching again.";
    } finally {
      if (request === revision) element("#more").disabled = false;
    }
  }
  element("form").onsubmit = (e) => {
    e.preventDefault();
    search = element("[name=query]").value.trim();
    void find(search);
  };
  element("#more").onclick = () => find(search, true);
  async function picker() {
    element("#picker").hidden = false;
    const { pins: stored } = await call("list_pins");
    pins = new Map(stored.map((p) => [p.id, p]));
    render();
    await find("");
  }
  if (inChat) {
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
      pins = new Map(structuredContent.saved ? [[current.id, current]] : []);
      render();
    };
  }
  return async () => {
    if (!inChat) await picker();
  };
}

function preparePin() {
  const button = document.querySelector("button");
  let id,
    opened = false;
  async function open() {
    if (opened || !id) return;
    opened = true;
    try {
      const response = await app.openLink({ url: "codex://threads/" + id });
      if (response?.isError) throw Error();
    } catch {
      opened = false;
      status.textContent = "ChatGPT could not open this chat.";
      button.hidden = false;
    }
  }
  button.onclick = open;
  app.ontoolresult = ({ structuredContent, isError }) => {
    if (
      isError ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
        structuredContent?.id,
      )
    ) {
      status.textContent = "This chat pin is unavailable.";
      return;
    }
    id = structuredContent.id;
    // Restoring an old plugin view must not redirect the user away from their current chat.
    const age = Date.now() - structuredContent.selectedAt;
    if (age >= 0 && age < 30000) void open();
    else {
      status.textContent = "Pinned chat";
      button.hidden = false;
    }
  };
}
const pinView = !!element("[data-pin]");
const ready = pinView ? preparePin() : prepareManager();
app
  .connect()
  .then(async () => {
    theme(app.getHostContext());
    await ready?.();
  })
  .catch(() => {
    status.textContent = "Could not connect to Desktop Mods.";
  });
