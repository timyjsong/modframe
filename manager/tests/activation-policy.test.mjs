import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { readActivationPolicy } from "../activation-policy.mjs";

test("activation policy rejects stale code, foreign receipts and pending removal", async (t) => {
  const home = await mkdtemp(path.join(tmpdir(), "mod-policy-"));
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 5 }));
  const native = path.join(
    home,
    "plugins/cache/desktop-mods/mod-manager/1.0.0/native",
  );
  const root = path.join(home, "mod-manager");
  await mkdir(native, { recursive: true });
  await mkdir(root);
  const file = path.join(root, "install.json");
  const receipt = {
    schema: 1,
    owner: "mod-manager",
    status: "installed",
    id: "synthetic",
    pluginId: "mod-manager@desktop-mods",
    codexHome: home,
    installRoot: root,
    version: "1.0.0",
  };
  const save = () => writeFile(file, JSON.stringify(receipt));
  await save();
  await writeFile(
    path.join(native, "policy.ini"),
    `\uFEFF[activation]\r\nmode=everyday\r\nminimumCreationTime=1\r\ninstallationId=synthetic\r\nreceipt=${file}\r\n`,
    "utf16le",
  );
  assert.equal((await readActivationPolicy(native)).receipt.id, "synthetic");
  receipt.id = "foreign";
  await save();
  await assert.rejects(readActivationPolicy(native), /does not belong/);
  receipt.id = "synthetic";
  receipt.version = "2.0.0";
  await save();
  await assert.rejects(readActivationPolicy(native), /does not belong/);
  receipt.version = "1.0.0";
  await save();
  await writeFile(path.join(root, "uninstall-request.json"), "{}");
  await assert.rejects(readActivationPolicy(native), /removal is pending/);
});
