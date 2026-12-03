import { readFile } from "node:fs/promises";
import path from "node:path";
import { inspectPluginHost } from "./test-support/plugin-host.mjs";
import { importPackage } from "./package-library.mjs";

async function main() {
  const [receiptFile, cli, library] = process.argv.slice(2);
  let receipt = JSON.parse(await readFile(receiptFile, "utf8"));
  if (!receipt.dataRoot) {
    const host = await inspectPluginHost(cli, receipt.codexHome);
    if (!host?.serverInfo)
      throw Error("The native plugin loader could not initialize Mod Manager.");
    receipt = JSON.parse(await readFile(receiptFile, "utf8"));
  }
  if (
    !receipt.dataRoot ||
    path.dirname(path.resolve(receipt.dataRoot)) !==
      path.resolve(receipt.codexHome, "plugins/data/agent-plugins")
  )
    throw Error("The native plugin data directory is unavailable.");
  if (library) importPackage(path.join(library, "rail-pins"), receipt.dataRoot);
  console.log("Initialized the installation and bundled mod library.");
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
