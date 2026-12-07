import assert from "node:assert/strict";
import { test } from "node:test";
import { explainAttachmentFailure } from "../native-host.mjs";

test("native compatibility failures identify recovery without exposing the helper command", () => {
  const failure = Object.assign(
    new Error("Command failed: private-path --target 123"),
    { code: 12 },
  );
  const explained = explainAttachmentFailure(failure);
  assert.match(explained.message, /app package changed/);
  assert.match(explained.message, /Saved mod data is preserved/);
  assert.doesNotMatch(explained.message, /private-path|123/);
  assert.equal(explained.cause, failure);
  assert.equal(explained.code, 12);
  assert.match(
    explainAttachmentFailure({ code: 14 }).message,
    /Quit and reopen/,
  );
  assert.match(
    explainAttachmentFailure({ code: 15 }).message,
    /runtime differs/,
  );
  assert.match(explainAttachmentFailure({ code: 18 }).message, /Check Doctor/);
  const unrelated = Object.assign(new Error("Denied"), { code: "EACCES" });
  assert.equal(explainAttachmentFailure(unrelated), unrelated);
});
