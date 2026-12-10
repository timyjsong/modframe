import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "playwright-core";

test(
  "browse, install and manage a mod from its catalog listing",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = new URL("../../experiments/native-rail/", import.meta.url);
    const [template, source] = await Promise.all([
      readFile(new URL("manager.html", root), "utf8"),
      readFile(new URL("plugins/rail-entry/dist/view.js", root), "utf8"),
    ]);
    const browser = await chromium.launch({
      channel: process.env.DESKTOP_MODS_BROWSER || "msedge",
      headless: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    let enabled = true,
      installed = false,
      showChatAction = true;
    const catalog = () => ({
      content: [],
      structuredContent: {
        mods: [
          {
            id: "rail-pins",
            name: "Rail Pins",
            description: "Pin chats",
            version: "1.0",
            details: "Drag a chat onto the rail.",
            installed,
            enabled,
            showChatAction,
          },
        ],
      },
    });
    await page.exposeFunction("handleWidgetRequest", ({ method, params }) => {
      if (method === "ui/initialize")
        return {
          protocolVersion: params.protocolVersion,
          hostInfo: { name: "Test host", version: "1" },
          hostCapabilities: { serverTools: {}, openLinks: {} },
          hostContext: { theme: "light" },
        };
      assert.equal(method, "tools/call");
      const args = params.arguments;
      if (params.name === "list_mods") return catalog();
      if (params.name === "set_mod_installed") {
        installed = args.installed;
        return catalog();
      }
      if (params.name === "set_rail_chat_action") {
        showChatAction = args.show;
        return catalog();
      }
      if (params.name === "set_mod_enabled") {
        assert.equal(args.id, "rail-pins");
        enabled = args.enabled;
        return catalog();
      }
      throw Error("Unexpected dashboard request");
    });
    await page.route("http://widget.test/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body:
          new URL(route.request().url()).pathname === "/"
            ? "<!doctype html><body></body>"
            : template.replace(
                "<!-- view -->",
                () =>
                  "<script>" +
                  source.replace(/<\/script/gi, "<\\/script") +
                  "</script>",
              ),
      }),
    );
    async function mount(path) {
      await page.goto("http://widget.test/");
      await page.evaluate((path) => {
        const frame = document.createElement("iframe");
        window.addEventListener("message", async ({ data, source }) => {
          if (
            source === frame.contentWindow &&
            data.method === "ui/notifications/initialized"
          )
            frame.dataset.connected = "true";
          if (source !== frame.contentWindow || data.id == null || !data.method)
            return;
          const result = await window.handleWidgetRequest(data);
          source.postMessage({ jsonrpc: "2.0", id: data.id, result }, "*");
        });
        frame.src = path;
        document.body.append(frame);
      }, path);
      await page.locator('iframe[data-connected="true"]').waitFor();
      return page.frameLocator("iframe");
    }
    const manager = await mount("/manager");
    const search = manager.getByRole("searchbox", { name: "Search mods" });
    await search.fill("no such mod");
    await manager.getByText("No matching mods.").waitFor();
    await search.fill("");
    await manager
      .getByRole("button", { name: "View Rail Pins details" })
      .click();
    const dialog = manager.getByRole("dialog");
    await dialog.getByRole("button", { name: "Install", exact: true }).click();
    await dialog.getByText("Rail Pins installed.").waitFor();
    await dialog.getByRole("button", { name: "Settings" }).click();
    await dialog.getByRole("switch").uncheck();
    await dialog.getByText("Settings saved.").waitFor();
    assert.equal(enabled, false);
    await dialog.getByRole("button", { name: "Done" }).click();
    await manager
      .getByRole("button", { name: "Installed", exact: true })
      .click();
    await manager.getByRole("button", { name: "Manage Rail Pins" }).click();
    await dialog.getByRole("button", { name: "Uninstall" }).click();
    await dialog.getByRole("button", { name: "Done" }).click();
    await manager.getByText("You haven’t installed any mods yet.").waitFor();
    assert.equal(await manager.locator("#chats,#pins,#picker").count(), 0);
  },
);
