import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { createManager } from "../runtime.mjs";
import { importPackage } from "../cli.mjs";
import { diagnose } from "../doctor.mjs";
import { writeJson, readJson, readPackage, publishPackage } from "../files.mjs";

const fixtures = fileURLToPath(new URL("../fixtures/", import.meta.url));
function environment(t) {
  const root = mkdtempSync(path.join(tmpdir(), "mod-manager-test-"));
  const managers = [];
  const open = async (options = {}) => {
    const manager = await createManager({
      workerUrl: new URL("../mod-worker.mjs", import.meta.url),
      dataRoot: root,
      ...options,
    });
    managers.push(manager);
    return manager;
  };
  t.after(async () => {
    for (const manager of managers) await manager.close();
    assert.equal(path.dirname(root), path.resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const add = (id) => importPackage(path.join(fixtures, id), root);
  const custom = (id, code, extra = {}) => {
    const directory = path.join(root, "library", id);
    mkdirSync(directory, { recursive: true });
    writeJson(path.join(directory, "mod.json"), {
      id,
      name: id,
      version: "1.0.0",
      apiVersion: 1,
      description: "Synthetic test mod.",
      ...extra,
    });
    writeFileSync(path.join(directory, "index.mjs"), code);
    return directory;
  };
  const data = (id) => readJson(path.join(root, "data", id + ".json"), null);
  return { root, open, add, custom, data };
}
const entry = (manager, id) =>
  manager.snapshot().mods.find((mod) => mod.id === id);

test("failed updates restore prior code and retain current data without restarting another mod", async (t) => {
  const env = environment(t);
  env.add("activation-counter");
  const stable = "export function activate() {}";
  env.custom("updatable", stable);
  const manager = await env.open();
  await manager.install("activation-counter");
  await manager.install("updatable");
  const dataFile = path.join(env.root, "data/updatable.json");
  writeJson(dataFile, { pins: ["synthetic-chat"] });
  env.custom(
    "updatable",
    "export function activate() { throw Error('candidate failed'); }",
    { version: "2.0.0" },
  );
  await assert.rejects(
    manager.install("updatable"),
    /candidate failed.*Previous package restored/,
  );
  assert.equal(entry(manager, "updatable").version, "1.0.0");
  assert.equal(entry(manager, "updatable").status, "active");
  assert.equal(entry(manager, "updatable").updateAvailable, true);
  assert.deepEqual(readJson(dataFile), { pins: ["synthetic-chat"] });
  assert.equal(env.data("activation-counter").activations, 1);
  assert.equal(
    readJson(path.join(env.root, "state.json")).mods.updatable.pendingUpdate,
    undefined,
  );
});

test("rollback verifies prior code, keeps current data and survives manager restart", async (t) => {
  const env = environment(t);
  env.custom("updatable", "export function activate() {}", {
    author: "Example Author",
    source: "https://example.com/mod",
    releaseNotes: "First release",
  });
  let manager = await env.open();
  await manager.install("updatable");
  env.custom("updatable", "export function activate() {}", {
    version: "2.0.0",
    releaseNotes: "Second release",
  });
  await manager.install("updatable");
  assert.equal(entry(manager, "updatable").rollbackVersion, "1.0.0");
  const dataFile = path.join(env.root, "data/updatable.json");
  writeJson(dataFile, { pins: ["added-after-update"] });
  await manager.close();
  manager = await env.open();
  await manager.rollback("updatable");
  assert.equal(entry(manager, "updatable").version, "1.0.0");
  assert.equal(entry(manager, "updatable").status, "active");
  assert.equal(entry(manager, "updatable").rollbackVersion, "2.0.0");
  assert.deepEqual(readJson(dataFile), { pins: ["added-after-update"] });
  const saved = readJson(path.join(env.root, "state.json")).mods.updatable;
  writeFileSync(
    path.join(
      env.root,
      "packages/updatable",
      saved.rollbackDigest,
      "index.mjs",
    ),
    "throw Error('tampered');",
  );
  assert.equal(entry(manager, "updatable").rollbackVersion, undefined);
  await assert.rejects(manager.rollback("updatable"), /verification failed/);
  assert.equal(entry(manager, "updatable").status, "active");
});

test("updates validate compatibility before stopping code and retain removed settings for rollback", async (t) => {
  const env = environment(t);
  const schema = {
    label: { type: "string", label: "Label", default: "Default" },
  };
  env.custom("updatable", "export function activate() {}", {
    settings: schema,
  });
  const manager = await env.open();
  await manager.install("updatable");
  await manager.setSettings("updatable", { label: "My setting" });
  env.custom("updatable", "throw Error('must not run');", {
    version: "2.0.0",
    capabilities: ["unsupported"],
  });
  await assert.rejects(
    manager.install("updatable"),
    /Unavailable capabilities/,
  );
  assert.equal(entry(manager, "updatable").status, "active");
  env.custom("updatable", "export function activate() {}", {
    version: "2.0.0",
    settings: { label: { type: "number", label: "Label", default: 1 } },
  });
  await assert.rejects(manager.install("updatable"), /Invalid value/);
  await manager.setEnabled("updatable", false);
  env.custom("updatable", "throw Error('disabled mod must not run');", {
    version: "2.0.0",
  });
  await manager.install("updatable");
  assert.equal(entry(manager, "updatable").status, "disabled");
  await manager.setSettings("updatable", {});
  await manager.rollback("updatable");
  assert.equal(entry(manager, "updatable").settings.label, "My setting");
  assert.equal(entry(manager, "updatable").status, "disabled");
});

test("interrupted update selects verified prior code before startup activation", async (t) => {
  const env = environment(t);
  env.custom("updatable", "export function activate() {}");
  let manager = await env.open();
  await manager.install("updatable");
  await manager.close();
  const stateFile = path.join(env.root, "state.json"),
    state = readJson(stateFile);
  const prior = state.mods.updatable.digest;
  const candidate = readPackage(
    env.custom(
      "updatable",
      "throw Error('interrupted candidate must not execute');",
      { version: "2.0.0" },
    ),
  );
  publishPackage(
    path.join(env.root, "packages/updatable"),
    candidate.digest,
    candidate,
  );
  state.mods.updatable = {
    ...state.mods.updatable,
    digest: candidate.digest,
    rollbackDigest: prior,
    pendingUpdate: { digest: prior },
  };
  writeJson(stateFile, state);
  manager = await env.open();
  assert.equal(entry(manager, "updatable").version, "1.0.0");
  assert.equal(entry(manager, "updatable").status, "active");
  assert.equal(readJson(stateFile).mods.updatable.pendingUpdate, undefined);
  assert.equal(readJson(stateFile).mods.updatable.rollbackDigest, undefined);
});

test("independent activation, live settings, disable, uninstall and reinstall preserve data", async (t) => {
  const env = environment(t);
  env.add("pulse");
  env.add("activation-counter");
  const manager = await env.open();
  assert.equal(entry(manager, "pulse").status, "available");
  await manager.install("pulse");
  await manager.install("activation-counter");
  await manager.setSettings("pulse", { interval: 100, label: "Test pulse" });
  assert.equal(env.data("activation-counter").activations, 1);
  await delay(220);
  const count = env.data("pulse").count;
  assert.ok(count >= 3);
  await manager.setEnabled("pulse", false);
  // A tick may finish while a lifecycle request is being dispatched. Compare
  // data after the request resolves, when the stopped-state contract applies.
  const paused = env.data("pulse").count;
  assert.ok(paused >= count);
  await delay(220);
  assert.equal(env.data("pulse").count, paused);
  assert.equal(entry(manager, "activation-counter").status, "active");
  await manager.setEnabled("pulse", true);
  assert.ok(env.data("pulse").count > paused);
  await manager.uninstall("pulse");
  assert.equal(existsSync(path.join(env.root, "packages/pulse")), false);
  const uninstalled = env.data("pulse").count;
  assert.ok(uninstalled > paused);
  await delay(220);
  assert.equal(env.data("pulse").count, uninstalled);
  await manager.install("pulse");
  assert.ok(env.data("pulse").count > uninstalled);
  assert.equal(entry(manager, "pulse").settings.label, "Test pulse");
  assert.equal(env.data("activation-counter").activations, 1);
});

test("restart restores enabled preferences and settings without requiring a renderer", async (t) => {
  const env = environment(t);
  env.add("pulse");
  env.add("activation-counter");
  let manager = await env.open();
  await manager.install("pulse");
  await manager.install("activation-counter");
  await manager.setEnabled("pulse", false);
  await manager.setSettings("activation-counter", {
    record: true,
    category: "Verification",
  });
  await manager.close();
  manager = await env.open();
  assert.equal(entry(manager, "pulse").status, "disabled");
  assert.equal(env.data("activation-counter").activations, 3);
  assert.equal(
    entry(manager, "activation-counter").settings.category,
    "Verification",
  );
});

test("unsupported capabilities and API versions block activation before importing code", async (t) => {
  const env = environment(t);
  env.custom("requires-ui", "throw Error('must not execute');", {
    capabilities: ["host.renderer"],
  });
  env.custom("future-api", "throw Error('must not execute');", {
    apiVersion: 2,
  });
  const manager = await env.open();
  for (const id of ["requires-ui", "future-api"]) {
    await manager.install(id);
    assert.equal(entry(manager, id).status, "blocked");
    assert.doesNotMatch(entry(manager, id).error, /must not execute/);
    assert.equal(entry(manager, id).enabled, true);
  }
});

test("activation failures unwind acquired resources and leave another mod active", async (t) => {
  const env = environment(t);
  env.add("activation-counter");
  const cleanupFile = path.join(env.root, "cleanup.json");
  env.custom(
    "broken",
    `import {writeFileSync} from "node:fs"; export function activate({onCleanup}) { onCleanup(() => writeFileSync(${JSON.stringify(cleanupFile)}, "done")); throw Error('fixture activation failed'); }`,
  );
  const manager = await env.open();
  await manager.install("activation-counter");
  await manager.install("broken");
  assert.equal(entry(manager, "broken").status, "error");
  assert.equal(readFileSync(cleanupFile, "utf8"), "done");
  assert.equal(entry(manager, "activation-counter").status, "active");
  assert.equal(env.data("activation-counter").activations, 1);
});

test("hung code, process exit and asynchronous exceptions stay inside the affected mod", async (t) => {
  const env = environment(t);
  env.add("activation-counter");
  env.custom("hung", "export function activate() { while (true) {} }");
  env.custom("exits", "export function activate() { process.exit(7); }");
  env.custom(
    "throws-later",
    "export function activate() { setTimeout(() => { throw Error('callback failure'); }, 30); }",
  );
  // Leave room for Windows worker startup while retaining a bounded hung-mod check.
  const manager = await env.open({ timeoutMs: 1500 });
  await manager.install("activation-counter");
  for (const id of ["hung", "exits", "throws-later"]) {
    await manager.install(id);
    await delay(100);
    assert.equal(entry(manager, id).status, "error");
    assert.equal(entry(manager, "activation-counter").status, "active");
    assert.equal(env.data("activation-counter").activations, 1);
    await manager.uninstall(id);
  }
});

test("timed out activation cannot write after its worker is stopped", async (t) => {
  const env = environment(t);
  env.custom(
    "slow",
    "export async function activate({storage}) { await new Promise(r => setTimeout(r, 1000)); storage.write({late:true}); }",
  );
  const manager = await env.open({ timeoutMs: 150 });
  await manager.install("slow");
  assert.equal(entry(manager, "slow").status, "error");
  await delay(1100);
  assert.equal(env.data("slow"), null);
});

test("cleanup failures are visible and do not prevent other mods from closing", async (t) => {
  const env = environment(t);
  env.add("activation-counter");
  env.custom(
    "bad-cleanup",
    "export function activate({onCleanup}) { onCleanup(() => { throw Error('fixture cleanup failed'); }); }",
  );
  const manager = await env.open();
  await manager.install("bad-cleanup");
  await manager.install("activation-counter");
  await assert.rejects(
    manager.setEnabled("bad-cleanup", false),
    /cleanup failed/,
  );
  assert.equal(entry(manager, "bad-cleanup").status, "error");
  assert.equal(entry(manager, "activation-counter").status, "active");
  await manager.close();
  assert.equal(existsSync(path.join(env.root, "runtime.lock")), false);
});

test("installed code is pinned until an explicit update, and tampering blocks execution", async (t) => {
  const env = environment(t);
  const directory = env.custom(
    "versioned",
    "export function activate({storage}) { storage.write({version:1}); }",
  );
  const manager = await env.open();
  await manager.install("versioned");
  writeFileSync(
    path.join(directory, "index.mjs"),
    "export function activate({storage}) { storage.write({version:2}); }",
  );
  await manager.refresh();
  await manager.setEnabled("versioned", true);
  assert.equal(env.data("versioned").version, 1);
  assert.equal(entry(manager, "versioned").updateAvailable, true);
  await manager.install("versioned");
  assert.equal(env.data("versioned").version, 2);
  const saved = readJson(path.join(env.root, "state.json")).mods.versioned;
  writeFileSync(
    path.join(env.root, "packages/versioned", saved.digest, "index.mjs"),
    "throw Error('tampered');",
  );
  await manager.setEnabled("versioned", true);
  assert.equal(entry(manager, "versioned").status, "error");
  assert.match(entry(manager, "versioned").error, /verification/);
});

test("invalid packages and settings cannot interrupt healthy mods or escape their directory", async (t) => {
  const env = environment(t);
  env.add("pulse");
  env.custom("invalid", "export function activate() {}", {
    entry: "../outside.mjs",
  });
  const manager = await env.open();
  await manager.install("pulse");
  assert.equal(manager.snapshot().issues.length, 1);
  await assert.rejects(
    manager.setSettings("pulse", { interval: 1, label: "invalid" }),
    /Invalid value/,
  );
  await assert.rejects(
    manager.setSettings("pulse", { unexpected: true }),
    /Unknown setting/,
  );
  await assert.rejects(manager.install("../outside"), /Invalid mod ID/);
  assert.equal(entry(manager, "pulse").status, "active");
  assert.equal(entry(manager, "pulse").settings.interval, 1000);
});

test("a second backend cannot share a profile and offline Doctor does not activate mods", async (t) => {
  const env = environment(t);
  env.add("activation-counter");
  const manager = await env.open();
  await manager.install("activation-counter");
  await assert.rejects(env.open(), /already running/);
  const report = diagnose(env.root);
  assert.equal(report.backendRunning, true);
  assert.equal(report.mods[0].package, "valid");
  assert.equal(env.data("activation-counter").activations, 1);
  await manager.close();
  assert.equal(diagnose(env.root).backendRunning, false);
});

test("corrupt manager state is preserved and startup releases its lock", async (t) => {
  const env = environment(t);
  const file = path.join(env.root, "state.json");
  writeFileSync(file, "{invalid");
  await assert.rejects(env.open());
  assert.equal(readFileSync(file, "utf8"), "{invalid");
  assert.equal(existsSync(path.join(env.root, "runtime.lock")), false);
  assert.equal(diagnose(env.root).issues.length, 1);
});

test("Doctor reports corrupt locks and malformed records without changing them", (t) => {
  const env = environment(t);
  writeFileSync(path.join(env.root, "runtime.lock"), "{invalid");
  writeJson(path.join(env.root, "state.json"), {
    schema: 1,
    mods: { broken: null },
  });
  const report = diagnose(env.root);
  assert.equal(report.issues.length, 2);
  assert.equal(report.mods[0].package, "invalid");
  assert.equal(
    readFileSync(path.join(env.root, "runtime.lock"), "utf8"),
    "{invalid",
  );
});
