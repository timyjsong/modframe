import { createHash, randomUUID } from "node:crypto";
import {
  readFile,
  writeFile,
  rename,
  readdir,
  stat,
  unlink,
} from "node:fs/promises";
import path from "node:path";

export const jobs = ["status", "rail", "cold-rail"];
const idPattern =
  /^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hashPattern = /^[0-9a-f]{64}$/;
const maxViewBytes = 8 * 1024 * 1024;
export const digest = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");

export async function atomicWrite(file, data) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temp, data, { flag: "wx" });
    await rename(temp, file);
  } finally {
    await unlink(temp).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
  }
}

export async function submit(exchange, kind, view) {
  if (!jobs.includes(kind)) throw Error("Unknown Workbench job.");
  const id = Date.now() + "-" + randomUUID();
  const job = { id, kind };
  if (kind !== "status") {
    if (!view?.length || view.length > maxViewBytes)
      throw Error("Invalid view size.");
    job.sha256 = digest(view);
    await atomicWrite(path.join(exchange, "builds", job.sha256 + ".js"), view);
  }
  await atomicWrite(
    path.join(exchange, "inbox", id + ".json"),
    JSON.stringify(job),
  );
  return job;
}

export async function nextJob(exchange, results, execute) {
  const files = (await readdir(path.join(exchange, "inbox"))).sort();
  for (const name of files) {
    const id = name.slice(0, -5);
    if (!name.endsWith(".json") || !idPattern.test(id)) continue;
    const resultFile = path.join(results, name);
    try {
      await stat(resultFile);
      continue;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    let result = {
      id,
      started: new Date().toISOString(),
      outcome: "invalid-request",
    };
    try {
      const job = JSON.parse(
        await readFile(path.join(exchange, "inbox", name), "utf8"),
      );
      if (job.id !== id || !jobs.includes(job.kind)) throw Error();
      const keys =
        job.kind === "status" ? ["id", "kind"] : ["id", "kind", "sha256"];
      if (Object.keys(job).some((key) => !keys.includes(key))) throw Error();
      let view;
      if (job.kind !== "status") {
        if (!hashPattern.test(job.sha256)) throw Error();
        const file = path.join(exchange, "builds", job.sha256 + ".js");
        if ((await stat(file)).size > maxViewBytes) throw Error();
        view = await readFile(file);
        if (!view.length || digest(view) !== job.sha256) throw Error();
      }
      result = {
        ...result,
        kind: job.kind,
        sha256: job.sha256,
        outcome: "test-error",
      };
      Object.assign(result, await execute(job, view));
    } catch {
      /* Keep the last completed stage. Diagnostic files contain only test metadata. */
    }
    await atomicWrite(
      resultFile,
      JSON.stringify({ ...result, finished: new Date().toISOString() }),
    );
    return true;
  }
  return false;
}
