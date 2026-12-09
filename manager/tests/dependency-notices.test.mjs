import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  bundledDependencies,
  writeDependencyNotices,
} from "../../scripts/dependency-notices.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "mod-notices-"));
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(tmpdir()));
    return rm(root, { recursive: true, force: true });
  });
  const directory = path.join(root, "node_modules/example-dependency");
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, "package.json"),
    JSON.stringify({
      name: "example-dependency",
      version: "1.0.0",
      license: "MIT",
    }),
  );
  await writeFile(
    path.join(root, "package-lock.json"),
    JSON.stringify({
      packages: {
        "node_modules/example-dependency": {
          version: "1.0.0",
          integrity: "sha512-synthetic",
        },
      },
    }),
  );
  const metafile = {
    outputs: {
      "bundle.js": {
        inputs: {
          "node_modules/example-dependency/index.js": { bytesInOutput: 20 },
          "node_modules/unused-build-tool/index.js": { bytesInOutput: 0 },
          "manager/runtime.mjs": { bytesInOutput: 30 },
        },
      },
    },
  };
  return { root, directory, metafile };
}

test("bundle notices retain complete upstream license and NOTICE text without unused tools or local paths", async (t) => {
  const { root, directory, metafile } = await fixture(t);
  await writeFile(
    path.join(directory, "LICENSE"),
    "Copyright Example Authors\r\nComplete upstream terms.\r\n",
  );
  await writeFile(path.join(directory, "NOTICE"), "Additional attribution.\n");
  const dependencies = await writeDependencyNotices(root, root, [
    metafile,
    metafile,
  ]);
  assert.equal(dependencies.length, 1);
  const text = await readFile(
    path.join(root, "THIRD-PARTY-NOTICES.txt"),
    "utf8",
  );
  assert.ok(
    text.includes("Copyright Example Authors\nComplete upstream terms.\n"),
  );
  assert.ok(text.includes("Additional attribution.\n"));
  assert.ok(!text.includes(root) && !text.includes("unused-build-tool"));
  const record = JSON.parse(
    await readFile(path.join(root, "dependencies.json"), "utf8"),
  );
  assert.equal(record.packages[0].notices.length, 2);
  assert.equal(record.packages[0].declaredLicense, "MIT");
  assert.match(record.noticesSha256, /^[a-f0-9]{64}$/);
  await writeDependencyNotices(root, root, [metafile]);
  assert.equal(
    await readFile(path.join(root, "THIRD-PARTY-NOTICES.txt"), "utf8"),
    text,
  );
});

test("missing license text and installed versions inconsistent with the lockfile block a build", async (t) => {
  const { root, directory, metafile } = await fixture(t);
  await assert.rejects(
    bundledDependencies(root, [metafile]),
    /Missing upstream license text/,
  );
  await writeFile(path.join(directory, "LICENSE"), "License terms.");
  await writeFile(
    path.join(directory, "package.json"),
    JSON.stringify({
      name: "example-dependency",
      version: "2.0.0",
      license: "MIT",
    }),
  );
  await assert.rejects(
    bundledDependencies(root, [metafile]),
    /does not match the lockfile/,
  );
});

test("built plugin carries its runtime dependency notices and the upstream licensing transition", async () => {
  const directory = new URL(
    "../../dist/mod-manager/plugins/mod-manager/",
    import.meta.url,
  );
  const record = JSON.parse(
    await readFile(new URL("dependencies.json", directory), "utf8"),
  );
  const text = await readFile(
    new URL("THIRD-PARTY-NOTICES.txt", directory),
    "utf8",
  );
  const iconNotices = await readFile(
    new URL("ICON-NOTICES.txt", directory),
    "utf8",
  );
  assert.ok(
    iconNotices.includes("ISC License") && iconNotices.includes("Cole Bemis"),
    "Both Lucide and inherited Feather attribution must ship with the controls.",
  );
  for (const name of [
    "@modelcontextprotocol/sdk",
    "@modelcontextprotocol/ext-apps",
    "zod",
  ])
    assert.ok(record.packages.some((dependency) => dependency.name === name));
  assert.ok(
    !record.packages.some((dependency) =>
      ["playwright-core", "prettier", "cross-spawn"].includes(dependency.name),
    ),
  );
  assert.ok(
    text.includes("licensing transition") &&
      text.includes("Apache License") &&
      text.includes("MIT License"),
  );
});
