import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Sidebar control", version: "0.0.1" });
app.connect().then(() => {
  document.documentElement.dataset.managerReady = "true";
});
