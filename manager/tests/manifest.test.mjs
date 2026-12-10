import assert from "node:assert/strict";
import { test } from "node:test";
import { manifest, settingsFor } from "../manifest.mjs";

const fixture = {
  id: "example",
  name: "Example",
  description: "Synthetic metadata.",
  version: "1.0.0",
  apiVersion: 1,
};
const field = { type: "string", label: "Text", default: "", maxLength: 4096 };

test("mod metadata and individual setting bounds are finite", () => {
  assert.equal(manifest(fixture).id, "example");
  assert.throws(
    () => manifest({ ...fixture, version: "1.0.0-" + "a".repeat(123) }),
    /version/,
  );
  assert.throws(
    () => manifest({ ...fixture, entry: "a".repeat(240) + ".mjs" }),
    /entry/,
  );
  assert.throws(
    () =>
      manifest({
        ...fixture,
        capabilities: Array.from({ length: 33 }, (_, n) => `cap-${n}`),
      }),
    /capabilities/,
  );
  assert.throws(
    () =>
      manifest({
        ...fixture,
        settings: Object.fromEntries(
          Array.from({ length: 65 }, (_, n) => [`field${n}`, field]),
        ),
      }),
    /64 settings/,
  );
  for (const maxLength of [-1, 0.5, 4097])
    assert.throws(
      () =>
        manifest({ ...fixture, settings: { text: { ...field, maxLength } } }),
      /bounds/,
    );
});

test("aggregate metadata and saved settings have separate byte budgets", () => {
  const settings = Object.fromEntries(
    Array.from({ length: 9 }, (_, n) => [`field${n}`, field]),
  );
  const mod = manifest({ ...fixture, settings });
  assert.deepEqual(
    settingsFor(mod),
    Object.fromEntries(Object.keys(settings).map((key) => [key, ""])),
  );
  const values = Object.fromEntries(
    Object.keys(settings).map((key) => [key, "a".repeat(4096)]),
  );
  assert.throws(() => settingsFor(mod, values), /settings exceed/);
  const defaults = Object.fromEntries(
    Object.entries(settings).map(([key, schema]) => [
      key,
      { ...schema, default: values[key] },
    ]),
  );
  assert.throws(
    () => manifest({ ...fixture, settings: defaults }),
    /metadata exceeds/,
  );
});
