import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { packageTransfer, IMPORT_CHUNK_BYTES } from "../package-transfer.mjs";
import { packageFromFiles } from "../files.mjs";

const metadata = {
  id: "example",
  name: "Example",
  version: "1.0.0",
  apiVersion: 1,
  description: "Test mod",
};
const files = () =>
  new Map([
    ["mod.json", Buffer.from(JSON.stringify(metadata))],
    ["index.mjs", Buffer.from("throw Error('import must not execute code');")],
    ["assets/data.bin", Buffer.alloc(IMPORT_CHUNK_BYTES + 7, 42)],
  ]);

test("folder transfer preserves exact bytes and historical package digests", () => {
  const input = files(),
    transfer = packageTransfer();
  const { token } = transfer.begin(
    [...input].map(([path, bytes]) => ({ path, size: bytes.length })),
  );
  for (const [path, bytes] of input)
    for (let offset = 0; offset < bytes.length; offset += IMPORT_CHUNK_BYTES)
      transfer.write({
        token,
        path,
        offset,
        data: bytes
          .subarray(offset, offset + IMPORT_CHUNK_BYTES)
          .toString("base64"),
      });
  const pkg = transfer.finish(token);
  assert.equal(pkg.digest, packageFromFiles(input).digest);
  assert.deepEqual(
    pkg.files.get("assets/data.bin"),
    input.get("assets/data.bin"),
  );
  const oldOrder = new Map([
    ["a/z", Buffer.from("1")],
    ["a.txt", Buffer.from("2")],
    ["index.mjs", input.get("index.mjs")],
    ["mod.json", input.get("mod.json")],
  ]);
  const oldHash = createHash("sha256");
  for (const [name, bytes] of oldOrder)
    oldHash
      .update(name)
      .update("\0")
      .update(String(bytes.length))
      .update("\0")
      .update(bytes);
  assert.equal(
    packageFromFiles(new Map([...oldOrder].reverse())).digest,
    oldHash.digest("hex"),
  );
});

test("transfer rejects unsafe paths, collisions, bounds and incomplete content", () => {
  for (const path of [
    "../escape",
    "/absolute",
    "a\\b",
    "C:/secret",
    "data:stream",
    "CON.txt",
    ".git/config",
    "a/../b",
    "a.",
    "node_modules/code",
  ])
    assert.throws(() => packageTransfer().begin([{ path, size: 0 }]), /path/);
  for (const paths of [
    ["a", "A"],
    ["a", "a/b"],
    ["A/x", "a/y"],
  ])
    assert.throws(() =>
      packageTransfer().begin(paths.map((path) => ({ path, size: 0 }))),
    );
  assert.throws(() =>
    packageTransfer().begin([{ path: "large", size: 16 * 1024 * 1024 + 1 }]),
  );
  const transfer = packageTransfer(),
    { token } = transfer.begin([{ path: "mod.json", size: 5 }]);
  assert.throws(
    () => transfer.begin([{ path: "new", size: 1 }]),
    /in progress/,
  );
  assert.throws(() =>
    transfer.write({ token, path: "mod.json", offset: 1, data: "YQ==" }),
  );
  assert.throws(() =>
    transfer.write({ token, path: "mod.json", offset: 0, data: "YQ=!" }),
  );
  assert.throws(() =>
    transfer.write({ token, path: "wrong", offset: 0, data: "YQ==" }),
  );
  assert.throws(() => transfer.finish(token), /not fully transferred/);
  assert.throws(() => transfer.finish(token), /expired/);
});

test("cancel and idle expiry release a transfer without publishing", () => {
  let now = 0;
  const transfer = packageTransfer({ now: () => now });
  const description = [{ path: "mod.json", size: 1 }];
  let { token } = transfer.begin(description);
  transfer.cancel("wrong-token");
  assert.throws(() => transfer.begin(description), /in progress/);
  transfer.cancel(token);
  ({ token } = transfer.begin(description));
  now += 300001;
  assert.throws(() => transfer.finish(token), /expired/);
  assert.ok(transfer.begin(description).token);
});
