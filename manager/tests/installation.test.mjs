import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { bindInstallation } from "../installation.mjs";
import { readJson, writeJson } from "../files.mjs";

test("installation binding rejects cross-profile data and pending removal before activation", (t) => {
  const home = mkdtempSync(path.join(tmpdir(), "mod-manager-installation-"));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  const root = path.join(home, "mod-manager");
  const data = path.join(home, "plugins/data/agent-plugins/synthetic-plugin");
  mkdirSync(root);
  const receipt = {
    schema: 1,
    owner: "mod-manager",
    id: "synthetic-installation",
    pluginId: "mod-manager@desktop-mods",
    codexHome: home,
    installRoot: root,
  };
  writeJson(path.join(root, "install.json"), receipt);
  assert.throws(
    () => bindInstallation(path.join(home, "unrelated"), root),
    /Invalid installation/,
  );
  assert.equal(readJson(path.join(root, "install.json")).dataRoot, undefined);
  assert.equal(bindInstallation(data, root).dataRoot, data);
  writeJson(path.join(root, "uninstall-request.json"), {
    requestedAt: "synthetic",
  });
  assert.throws(() => bindInstallation(data, root), /removal is pending/);
});
