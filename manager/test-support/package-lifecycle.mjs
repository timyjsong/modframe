import assert from "node:assert/strict";
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { childPath, readJson, writeJson } from "../files.mjs";

// A synthetic local package exercises the same file input and app RPC used by
// a person. The caller owns a disposable/headless profile, never the live app.
export async function checkPackageLifecycle({ ui, library, dataRoot, output }) {
  const id = "package-lifecycle-check";
  const folder = childPath(output, id);
  const dataFile = childPath(dataRoot, "data", id + ".json");
  const state = () =>
    readJson(childPath(dataRoot, "state.json"), { mods: {} }).mods[id];
  assert.ok(
    !state()?.installed,
    "The lifecycle fixture must not already be installed.",
  );
  await mkdir(folder, { recursive: true });
  const good =
    "export function activate({storage}) { const data = storage.read() ?? {}; storage.write({...data, activations: (data.activations ?? 0) + 1}); }";
  async function prepare(version, code = good) {
    await writeFile(
      childPath(folder, "mod.json"),
      JSON.stringify({
        id,
        name: "Package Lifecycle Check",
        description: "Synthetic package for installation tests.",
        apiVersion: 1,
        version,
        author: "Example Author",
        source: "https://example.com/mod",
        releaseNotes: `Notes for ${version}`,
      }),
    );
    await writeFile(childPath(folder, "index.mjs"), code);
    await writeFile(childPath(folder, "asset.bin"), Buffer.alloc(300000, 7));
  }
  async function until(check, label) {
    const end = Date.now() + 30000;
    while (!(await check())) {
      assert.ok(
        Date.now() < end,
        `Package lifecycle check timed out: ${label}. Status: ${await ui.text("#dialog-status")} / ${await ui.text("#dashboard-status")}`,
      );
      await delay(100);
    }
  }
  async function upload() {
    await library();
    await ui.setInputFiles("#import-folder", [folder]);
    await until(
      async () =>
        (await ui.text("#mod-name")) === "Package Lifecycle Check" &&
        !(await ui.inspect(() => document.querySelector("#details").hidden)),
      "import details",
    );
    assert.match(await ui.text("#package-metadata"), /Example Author/);
  }
  try {
    await prepare("1.0.0");
    await upload();
    assert.ok(
      !state()?.installed,
      "Import must not install or execute the package.",
    );
    await ui.click("#install");
    await until(
      async () => (await ui.text("#version")).includes("Active"),
      "initial activation",
    );
    writeJson(dataFile, { ...readJson(dataFile), retained: "current-data" });
    await prepare("2.0.0");
    await upload();
    await until(
      async () => (await ui.text("#update")).includes("2.0.0"),
      "update metadata",
    );
    assert.equal(await ui.text("#release-notes"), "Notes for 2.0.0");
    await ui.click("#update");
    await until(
      async () =>
        (await ui.text("#version")).includes("2.0.0") &&
        (await ui.text("#dialog-status")).includes("updated"),
      "update activation",
    );
    await ui.click("#rollback");
    await until(
      async () =>
        (await ui.text("#version")).includes("1.0.0") &&
        (await ui.text("#dialog-status")).includes("restored"),
      "rollback activation",
    );
    assert.equal(readJson(dataFile).retained, "current-data");
    await prepare(
      "3.0.0",
      "export function activate() { throw Error('synthetic update failure'); }",
    );
    await upload();
    await ui.click("#update");
    await until(
      async () =>
        (await ui.text("#dialog-status")).includes("Previous package restored"),
      "failed update recovery",
    );
    assert.match(await ui.text("#version"), /1.0.0.*Active/);
    assert.equal(readJson(dataFile).retained, "current-data");
    await writeFile(
      childPath(output, "package-details.png"),
      await ui.screenshot(),
    );
    await ui.click("#install");
    await until(() => !state().installed, "uninstall");
    assert.equal(readJson(dataFile).retained, "current-data");
    return {
      import: true,
      update: true,
      rollback: true,
      failedUpdateRecovery: true,
      retainedData: true,
    };
  } finally {
    // Only remove this owned library fixture after it has been uninstalled.
    if (!state()?.installed) {
      await rm(childPath(dataRoot, "library", id), {
        recursive: true,
        force: true,
      });
      await rm(dataFile, { force: true });
      await library();
      await ui.click("#refresh");
      await until(
        async () =>
          (await ui.text("#dashboard-status")).includes("Library refreshed"),
        "cleanup refresh",
      );
    }
  }
}
