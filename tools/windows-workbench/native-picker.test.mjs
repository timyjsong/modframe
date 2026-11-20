import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "playwright-core";

test(
  "save the current chat or choose a chat by title",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = new URL("../../experiments/native-rail/", import.meta.url);
    const [template, source, pinTemplate] = await Promise.all([
      readFile(new URL("manager.html", root), "utf8"),
      readFile(new URL("plugins/rail-entry/dist/view.js", root), "utf8"),
      readFile(new URL("pin.html", root), "utf8"),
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
    const opened = [];
    const fixtureKey = "pin_" + "a".repeat(32);
    const remote = { ...other, hostId: "ssh:work+example/lab" };
    let destination = { id: chat.id };
    let enabled = true;
    const catalog = () => ({
      content: [],
      structuredContent: {
        mods: [
          {
            id: "rail-pins",
            name: "Rail Pins",
            version: "0.4.0",
            description: "Local chat shortcuts",
            enabled,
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
      if (method === "ui/open-link") {
        opened.push(params.url);
        return {};
      }
      assert.equal(method, "tools/call");
      const args = params.arguments;
      if (params.name === "resolve_pin") {
        assert.equal(args.key, fixtureKey);
        return enabled
          ? { content: [], structuredContent: destination }
          : { isError: true, content: [] };
      }
      if (params.name === "list_mods") return catalog();
      if (params.name === "set_mod_enabled") {
        assert.equal(args.id, "rail-pins");
        enabled = args.enabled;
        return catalog();
      }
      if (params.name === "list_pins")
        return { content: [], structuredContent: { pins: [] } };
      if (params.name === "find_chats")
        return {
          content: [],
          structuredContent: {
            chats: (args.source === "ssh" ? [remote] : [chat, other]).filter(
              (c) => c.title.includes(args.query),
            ),
            nextCursor: null,
          },
        };
      assert.equal(params.name, "save_chat");
      saved.push(args);
      return {
        content: [],
        structuredContent: {
          pins: [chat, other, remote].filter((c) =>
            saved.some((s) => s.id === c.id && s.hostId === c.hostId),
          ),
        },
      };
    });
    await page.route("http://widget.test/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      const html =
        path === "/"
          ? "<!doctype html><body></body>"
          : (path === "/pin"
              ? pinTemplate.replace("data-pin", `data-pin="${fixtureKey}"`)
              : template
            )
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
    const picker = await mount("/manager");
    await picker.getByRole("heading", { name: "Installed mods" }).waitFor();
    assert.equal(await picker.getByRole("searchbox").count(), 0);
    const toggle = picker.getByRole("switch", { name: "Enable Rail Pins" });
    await toggle.uncheck();
    await picker.getByText("Rail Pins disabled.", { exact: false }).waitFor();
    assert.equal(
      await picker
        .getByRole("button", { name: "Rail Pins settings" })
        .isDisabled(),
      true,
    );
    await toggle.check();
    await picker.getByRole("button", { name: "Rail Pins settings" }).click();
    await picker.getByRole("dialog", { name: "Rail Pins" }).waitFor();
    assert.equal(
      await picker
        .getByRole("dialog")
        .locator("input:not([type=search])")
        .count(),
      0,
    );
    await picker.getByRole("searchbox").fill("Second");
    await picker.getByRole("button", { name: "Search", exact: true }).click();
    await picker
      .getByRole("button", { name: "Save Second chat", exact: true })
      .click();
    await picker.getByText("Saved to Explore.", { exact: true }).waitFor();
    assert.deepEqual(saved, [{ id: other.id }]);
    await picker
      .getByRole("combobox", { name: "Chat location" })
      .selectOption("ssh");
    await picker.getByText(remote.hostId, { exact: true }).waitFor();
    await picker
      .getByRole("button", { name: "Save Second chat", exact: true })
      .click();
    await picker
      .getByRole("button", { name: "Saved Second chat", exact: true })
      .waitFor();
    assert.deepEqual(saved[1], { id: other.id, hostId: remote.hostId });
    await picker.getByRole("button", { name: "Done" }).click();
    assert.equal(await picker.getByRole("dialog").count(), 0);

    const panel = await mount("/thread");
    await panel.getByText("Opening this chat…", { exact: true }).waitFor();
    await page.evaluate((chat) => {
      document.querySelector("iframe").contentWindow.postMessage(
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
    assert.deepEqual(saved[2], { id: chat.id, fromCurrentChat: true });
    await page.addInitScript(() => {
      if (location.search === "?background")
        Object.defineProperty(document, "visibilityState", {
          value: "hidden",
          configurable: true,
        });
    });
    const background = await mount("/pin?background");
    assert.deepEqual(opened, []);
    await background.locator("main").evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await background
      .getByText("If the chat hasn’t appeared, open it again.")
      .waitFor();
    const pin = await mount("/pin");
    await pin
      .getByText("If the chat hasn’t appeared, open it again.")
      .waitFor();
    const revisited = await mount("/pin");
    await revisited
      .getByText("If the chat hasn’t appeared, open it again.")
      .waitFor();
    destination = { id: remote.id, hostId: remote.hostId };
    const remotePin = await mount("/pin");
    await remotePin
      .getByText("If the chat hasn’t appeared, open it again.")
      .waitFor();
    enabled = false;
    await remotePin.getByRole("button", { name: "Open chat" }).click();
    await remotePin
      .getByText("This chat could not be opened.", { exact: false })
      .waitFor();
    assert.deepEqual(opened, [
      ...Array(3).fill("codex://threads/" + chat.id),
      "codex://threads/" + remote.id + "?hostId=ssh%3Awork%2Bexample%2Flab",
    ]);
  },
);
