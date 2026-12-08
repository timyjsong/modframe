import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  applyHostFonts,
} from "@modelcontextprotocol/ext-apps";
import { dashboard } from "./dashboard.mjs";
import { version } from "../plugin.json";
import { connectNativeNavigation } from "./native-navigation.mjs";

const app = new App({ name: "Mod Manager", version });
function theme(context) {
  if (context?.theme) applyDocumentTheme(context.theme);
  if (context?.styles?.variables)
    applyHostStyleVariables(context.styles.variables);
  if (context?.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
}
app.onhostcontextchanged = theme;
async function call(name, args = {}) {
  const response = await app.callServerTool({ name, arguments: args });
  if (response.isError || !response.structuredContent)
    throw Error(
      response.content?.find((item) => item.type === "text")?.text ??
        "The request failed.",
    );
  return response.structuredContent;
}
app
  .connect()
  .then(async () => {
    theme(app.getHostContext());
    const page = dashboard(call, { openLink: (url) => app.openLink({ url }) });
    await page.load();
    const disconnect = connectNativeNavigation(page);
    addEventListener(
      "pagehide",
      () => {
        disconnect();
        page.dispose();
      },
      { once: true },
    );
  })
  .catch(() => {
    document.getElementById("dashboard-status").textContent =
      "Could not connect to Mod Manager. Reopen this page to retry.";
  });
