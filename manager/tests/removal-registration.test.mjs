import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test(
  "uninstall verifies ownership before either registration removal",
  { skip: process.platform !== "win32" },
  () => {
    const result = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        fileURLToPath(
          new URL("../test-support/removal-registration.ps1", import.meta.url),
        ),
      ],
      { encoding: "utf8", windowsHide: true },
    );
    assert.match(result, /Registration ownership: 7 cases passed/);
  },
);
