import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { version } from "./plugins/rail-entry/plugin.json";

const app = new App({ name: "Desktop Mods", version });
const status = document.querySelector('[role="status"]');
function theme(context) {
  if (context?.theme) applyDocumentTheme(context.theme);
  if (context?.styles?.variables)
    applyHostStyleVariables(context.styles.variables);
}
app.onhostcontextchanged = theme;
async function manager() {
  const form = document.querySelector("form");
  const list = document.querySelector("ul");
  async function update(name, args, message = "") {
    const response = await app.callServerTool({ name, arguments: args });
    if (response.isError || !Array.isArray(response.structuredContent?.pins))
      throw Error();
    list.replaceChildren(
      ...response.structuredContent.pins.map(({ id, title }) => {
        const row = document.createElement("li");
        const text = document.createElement("span");
        text.textContent = title;
        const remove = document.createElement("button");
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", "Remove " + title);
        remove.onclick = () =>
          update("remove_pin", { id }, "Removed.").catch(() => {
            status.textContent = "Could not remove this chat.";
          });
        row.append(text, remove);
        return row;
      }),
    );
    status.textContent = message;
  }
  await update("list_pins", {});
  form.querySelector("button").disabled = false;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const args = Object.fromEntries(new FormData(form));
    try {
      await update(
        "save_pin",
        args,
        "Saved. If Explore is already open, check again on your next launch.",
      );
      form.reset();
    } catch {
      status.textContent =
        "Could not save. Enter a local Codex thread ID or a codex://threads/ link and a name.";
    }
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
const pinView = !!document.querySelector("[data-pin]");
if (pinView) preparePin();
app
  .connect()
  .then(async () => {
    theme(app.getHostContext());
    if (!pinView) await manager();
  })
  .catch(() => {
    status.textContent = "Could not connect to Desktop Mods.";
  });
