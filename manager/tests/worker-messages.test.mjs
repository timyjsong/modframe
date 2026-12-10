import assert from "node:assert/strict";
import { test } from "node:test";
import { validWorkerMessage } from "../worker-messages.mjs";

test("worker protocol checks event shapes before supervisor dispatch", () => {
  for (const value of [
    null,
    undefined,
    [],
    "ready",
    {},
    { type: "unknown" },
    { type: "phase" },
    { type: "phase", phase: "unknown" },
    { type: "failed", error: {} },
    { type: "stopped" },
  ])
    assert.equal(validWorkerMessage(value), false);
  for (const value of [
    { type: "ready" },
    { type: "active" },
    { type: "failed", error: "Failure detail" },
    { type: "stopped", error: "" },
    ...["mod-import", "mod-activate", "native-ui-start", "native-ui-ready"].map(
      (phase) => ({ type: "phase", phase }),
    ),
  ])
    assert.equal(validWorkerMessage(value), true);
});
