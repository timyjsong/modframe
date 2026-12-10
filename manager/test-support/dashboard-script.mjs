import { build } from "esbuild";
import { fileURLToPath } from "node:url";

// Exercise the dashboard's real module graph instead of stripping export text.
export async function dashboardScript() {
  const result = await build({
    entryPoints: [
      fileURLToPath(new URL("../ui/dashboard.mjs", import.meta.url)),
    ],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "ManagerDashboard",
    platform: "browser",
    target: "es2022",
  });
  return (
    result.outputFiles[0].text +
    "\nconst dashboard = ManagerDashboard.dashboard;"
  );
}
