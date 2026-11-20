import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "playwright-core";

test(
  "save the current chat or choose a chat by title",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = new URL("../../experiments/native-rail/", import.meta.url);
    const [template, source] = await Promise.all([
      readFile(new URL("manager.html", root), "utf8"),
      readFile(new URL("plugins/rail-entry/dist/view.js", root), "utf8"),
    ]);
    const chat = {
      id: "00000000-0000-4000-a000-000000000001",
      title: "Example chat",
    };
    const other = {
      id: "00000000-0000-4000-a000-000000000002",
      title: "Second chat",
    };
    const browser = await chromium.launch({
      channel: process.env.DESKTOP_MODS_BROWSER || "msedge",
      headless: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const saved = [];
    await page.exposeFunction("handleWidgetRequest", ({ method, params }) => {
      if (method === "ui/initialize")
        return {
          protocolVersion: params.protocolVersion,
          hostInfo: { name: "Test host", version: "1" },
          hostCapabilities: { serverTools: {} },
          hostContext: { theme: "light" },
        };
      assert.equal(method, "tools/call");
      const args = params.arguments;
      if (params.name === "list_pins")
        return { content: [], structuredContent: { pins: [] } };
      if (params.name === "find_chats")
        return {
          content: [],
          structuredContent: {
            chats: [chat, other].filter((c) => c.title.includes(args.query)),
            nextCursor: null,
          },
        };
      assert.equal(params.name, "save_chat");
      saved.push(args);
      return {
        content: [],
        structuredContent: {
          pins: [chat, other].filter((c) => c.id === args.id),
        },
      };
    });
    await page.route("http://widget.test/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      const html =
        path === "/"
          ? "<!doctype html><body></body>"
          : template
              .replace(
                "<main>",
                path === "/thread" ? "<main data-current>" : "<main>",
              )
              .replace(
                "<!-- view -->",
                () =>
                  "<script>" +
                  source.replace(/<\/script/gi, "<\\/script") +
                  "</script>",
              );
      return route.fulfill({ contentType: "text/html", body: html });
    });
    async function mount(path) {
      await page.goto("http://widget.test/");
      await page.evaluate((path) => {
        const frame = document.createElement("iframe");
        window.addEventListener("message", async ({ data, source }) => {
          if (source !== frame.contentWindow || data.id == null || !data.method)
            return;
          const result = await window.handleWidgetRequest(data);
          source.postMessage({ jsonrpc: "2.0", id: data.id, result }, "*");
        });
        frame.src = path;
        document.body.append(frame);
      }, path);
      return page.frameLocator("iframe");
    }
    const picker = await mount("/manager");
    assert.equal(await picker.locator("input:not([type=search])").count(), 0);
    await picker.getByRole("searchbox").fill("Second");
    await picker.getByRole("button", { name: "Search", exact: true }).click();
    await picker
      .getByRole("button", { name: "Save Second chat", exact: true })
      .click();
    await picker.getByText("Saved to Explore.", { exact: true }).waitFor();
    assert.deepEqual(saved, [{ id: other.id }]);

    const panel = await mount("/thread");
    await panel.getByText("Opening this chat…", { exact: true }).waitFor();
    await page.evaluate((chat) => {
      document
        .querySelector("iframe")
        .contentWindow.postMessage(
          {
            jsonrpc: "2.0",
            method: "ui/notifications/tool-result",
            params: {
              content: [],
              structuredContent: { current: chat, saved: false },
            },
          },
          "*",
        );
    }, chat);
    await panel
      .getByRole("button", { name: "Save this chat", exact: true })
      .click();
    await panel
      .getByRole("button", { name: "Remove saved chat", exact: true })
      .waitFor();
    assert.deepEqual(saved[1], { id: chat.id, fromCurrentChat: true });
  },
);
