import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { digest, jobs, submit } from "./queue.mjs";

const kit = path.join(process.env.ProgramData, "WindowsWorkbench");
const kind = process.argv[2];
if (!jobs.includes(kind) || process.argv.length !== 3)
  throw Error("Use status, rail, or cold-rail.");
const experiment = fileURLToPath(
  new URL("../../experiments/native-rail/", import.meta.url),
);
let view;
if (kind !== "status") {
  // The worker installs a fixed native plugin host. Never label changes to it as a tested UI build.
  const files = JSON.parse(
    await readFile(path.join(kit, "host-hashes.json"), "utf8"),
  );
  for (const [name, expected] of Object.entries(files)) {
    if (digest(await readFile(path.join(experiment, name))) !== expected)
      throw Error("The installed test host differs from this build: " + name);
  }
  view = await readFile(
    path.join(experiment, "plugins/rail-entry/dist/view.js"),
  );
}
const job = await submit(kit, kind, view);
console.log(
  JSON.stringify({
    ...job,
    result: path.join(
      process.env.ProgramData,
      "WindowsWorkbenchResults",
      job.id + ".json",
    ),
  }),
);
