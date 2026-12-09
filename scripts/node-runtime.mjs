import { readFile, mkdir, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import runtime from "../manager/windows/node-runtime.json" with { type: "json" };

export async function verifyNodeRuntime(directory) {
  const manifest = JSON.parse(
    await readFile(path.join(directory, "runtime.json"), "utf8"),
  );
  for (const [key, value] of Object.entries(runtime))
    if (manifest[key] !== value)
      throw Error("Bundled Node manifest does not match the pinned runtime.");
  for (const [name, expected] of [
    ["node.exe", runtime.executableSha256],
    ["LICENSE", runtime.licenseSha256],
  ]) {
    const hash = createHash("sha256")
      .update(await readFile(path.join(directory, name)))
      .digest("hex");
    if (hash !== expected)
      throw Error(`Bundled Node ${name} failed checksum verification.`);
  }
}

export async function bundleNodeRuntime(root, plugin) {
  const source = path.join(
    root,
    "work/node-runtime",
    `${runtime.version}-win-x64`,
  );
  await verifyNodeRuntime(source);
  const destination = path.join(plugin, "runtime");
  await mkdir(destination, { recursive: true });
  for (const name of ["node.exe", "LICENSE", "runtime.json"])
    await copyFile(path.join(source, name), path.join(destination, name));
  await verifyNodeRuntime(destination);
}
