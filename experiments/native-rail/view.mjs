import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { dashboard } from "./dashboard.mjs";
import { version } from "./plugins/rail-entry/plugin.json";

const app = new App({ name: "Mod Manager", version });
const status = document.querySelector("#dashboard-status");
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

app
  .connect()
  .then(async () => {
    theme(app.getHostContext());
    await dashboard(call)();
  })
  .catch(() => {
    status.textContent = "Could not connect to Mod Manager.";
  });
