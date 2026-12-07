import assert from "node:assert/strict";
import { test } from "node:test";
import { hostHealth } from "../host-health.mjs";
import { explainAttachmentFailure } from "../native-host.mjs";

const snapshot = {
  capabilities: [],
  mods: [
    {
      id: "interface",
      installed: true,
      enabled: true,
      capabilities: ["app.ui"],
    },
    {
      id: "disabled",
      installed: true,
      enabled: false,
      capabilities: ["app.ui"],
    },
    {
      id: "available",
      installed: false,
      enabled: true,
      capabilities: ["app.ui"],
    },
    { id: "background", installed: true, enabled: true, capabilities: [] },
  ],
};

test("native failure reports only affected enabled mods without leaking helper details or changing state", () => {
  const before = structuredClone(snapshot);
  const failure = explainAttachmentFailure(
    Object.assign(new Error("private-command-path secret-token"), { code: 12 }),
  );
  const report = hostHealth(snapshot, { nativeIncluded: true, failure });
  assert.equal(report.code, "incompatible");
  assert.deepEqual(report.affectedMods, ["interface"]);
  assert.match(report.nextAction, /compatible Mod Manager release/);
  assert.ok(report.testedAppVersion);
  assert.doesNotMatch(JSON.stringify(report), /private-command|secret-token/);
  assert.deepEqual(snapshot, before);
  assert.equal(
    hostHealth(snapshot, { nativeIncluded: true, failure: { code: 15 } }).code,
    "incompatible",
  );
});

test("a live connection supersedes earlier failures and a plugin-only build does not claim compatibility", () => {
  const live = hostHealth(
    { ...snapshot, capabilities: ["app.ui"] },
    { nativeIncluded: true, failure: { code: 12 } },
  );
  assert.equal(live.code, "connected");
  assert.deepEqual(live.affectedMods, []);
  assert.equal(live.nextAction, "");
  const pluginOnly = hostHealth(snapshot);
  assert.equal(pluginOnly.code, "not-included");
  assert.equal(pluginOnly.testedAppVersion, null);
});

test("restart, timeout and unknown failures provide bounded recovery advice without guessing a version mismatch", () => {
  const health = (code) =>
    hostHealth(snapshot, { nativeIncluded: true, failure: { code } });
  assert.equal(health(14).code, "profile-or-restart");
  assert.match(health(14).detail, /different app profile/);
  assert.equal(health("NATIVE_START_TIMEOUT").code, "timeout");
  assert.equal(health(18).code, "unavailable");
  assert.equal(health("EACCES").code, "unavailable");
});
