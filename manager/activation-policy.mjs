import { readFile, access } from "node:fs/promises";
import path from "node:path";

export async function readActivationPolicy(native) {
  const text = (
    await readFile(path.join(native, "policy.ini"), "utf16le")
  ).replace(/^\uFEFF/, "");
  const policy = {};
  for (const line of text.split(/\r?\n/)) {
    const separator = line.indexOf("=");
    if (separator > 0)
      policy[line.slice(0, separator)] = line.slice(separator + 1);
  }
  if (
    !["development", "everyday"].includes(policy.mode) ||
    !path.isAbsolute(policy.receipt || "") ||
    !/^\d+$/.test(policy.minimumCreationTime || "")
  )
    throw Error("Invalid native activation policy.");
  const receipt = JSON.parse(await readFile(policy.receipt, "utf8"));
  if (
    receipt.schema !== 1 ||
    receipt.owner !== "mod-manager" ||
    receipt.status !== "installed" ||
    receipt.id !== policy.installationId ||
    receipt.pluginId !== "mod-manager@desktop-mods" ||
    path.resolve(receipt.installRoot) !==
      path.resolve(receipt.codexHome, "mod-manager") ||
    path.resolve(receipt.codexHome, "mod-manager/install.json") !==
      path.resolve(policy.receipt) ||
    path.resolve(
      receipt.codexHome,
      "plugins/cache/desktop-mods/mod-manager",
      receipt.version,
      "native",
    ) !== path.resolve(native)
  )
    throw Error(
      "The native adapter does not belong to the current installation.",
    );
  try {
    await access(path.join(receipt.installRoot, "uninstall-request.json"));
    throw Error("Mod Manager removal is pending.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return { policy, receipt };
}
