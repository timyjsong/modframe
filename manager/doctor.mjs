import path from "node:path";
import { API_VERSION, modId, settingsFor } from "./manifest.mjs";
import { childPath, readJson, readPackage } from "./files.mjs";
import { VERSION } from "./runtime.mjs";

// Read-only diagnosis of saved configuration. Never import mod code or upload data.
export function diagnose(dataRoot) {
  if (!path.isAbsolute(dataRoot))
    throw Error("An absolute profile data directory is required.");
  const report = {
    version: VERSION,
    apiVersion: API_VERSION,
    backendRunning: false,
    mods: [],
    issues: [],
  };
  let owner;
  try {
    owner = readJson(childPath(dataRoot, "runtime.lock"), null);
  } catch {
    report.issues.push("Runtime lock is unreadable. It has not been changed.");
  }
  if (Number.isInteger(owner?.pid) && owner.pid > 0) {
    try {
      process.kill(owner.pid, 0);
      report.backendRunning = true;
    } catch {
      /* Not running. */
    }
  }
  let state;
  try {
    state = readJson(childPath(dataRoot, "state.json"), {
      schema: 1,
      mods: {},
    });
    if (
      state.schema !== 1 ||
      !state.mods ||
      typeof state.mods !== "object" ||
      Array.isArray(state.mods)
    )
      throw Error();
  } catch {
    report.issues.push(
      "Manager state is unreadable or unsupported. It has not been changed.",
    );
    return report;
  }
  for (const [id, saved] of Object.entries(state.mods)) {
    if (saved?.installed === false) continue;
    const entry = {
      id,
      enabled: saved?.enabled,
      package: "valid",
      version: "",
    };
    try {
      modId(id);
      if (
        !saved ||
        typeof saved.installed !== "boolean" ||
        typeof saved.enabled !== "boolean"
      )
        throw Error();
      if (!/^[a-f0-9]{64}$/.test(saved.digest)) throw Error();
      const pkg = readPackage(
        childPath(dataRoot, "packages", id, saved.digest),
      );
      if (pkg.manifest.id !== id || pkg.digest !== saved.digest) throw Error();
      entry.version = pkg.manifest.version;
      settingsFor(pkg.manifest, saved.settings);
      if (pkg.manifest.apiVersion !== API_VERSION)
        report.issues.push(`${id}: incompatible mod API.`);
      if (pkg.manifest.capabilities.length)
        report.issues.push(
          `${id}: host capabilities need a live connection check.`,
        );
    } catch {
      entry.package = "invalid";
      report.issues.push(
        `${id}: installed package or settings failed validation.`,
      );
    }
    report.mods.push(entry);
  }
  report.runtimeNote =
    "Saved configuration is checked here. Use the plugin Diagnostics page for live activation status.";
  return report;
}
