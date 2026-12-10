import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { digest, nextJob, submit } from "./queue.mjs";

test("separate builds, tampered input and completed requests after restart", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workbench-queue-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ["inbox", "builds", "results"])
    await mkdir(path.join(root, dir));
  const results = path.join(root, "results");
  const jobs = await Promise.all(
    ["first", "second", "tampered", "bad job"].map((label) =>
      submit(root, "rail", Buffer.from(label)),
    ),
  );
  const status = await submit(root, "status");
  await writeFile(
    path.join(root, "builds", jobs[2].sha256 + ".js"),
    "modified",
  );
  await writeFile(
    path.join(root, "inbox", jobs[3].id + ".json"),
    JSON.stringify({ ...jobs[3], command: "unexpected" }),
  );
  const ran = [];
  async function execute(job, bytes) {
    ran.push(job.id);
    if (job.kind === "rail") assert.equal(digest(bytes), job.sha256);
    return { outcome: "passed" };
  }
  while (await nextJob(root, results, execute)) {
    /* Drain the persisted queue. */
  }
  assert.deepEqual(ran.sort(), [jobs[0].id, jobs[1].id, status.id].sort());
  for (const job of jobs.slice(2)) {
    const report = JSON.parse(
      await readFile(path.join(results, job.id + ".json")),
    );
    assert.equal(report.outcome, "invalid-request");
  }
  assert.equal(
    await nextJob(root, results, () => assert.fail("reran a completed job")),
    false,
  );
});
