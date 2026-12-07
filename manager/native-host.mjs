import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { connectService } from "./service-client.mjs";
import { readActivationPolicy } from "./activation-policy.mjs";
import qualified from "./native/qualified-build.json" with { type: "json" };

const run = promisify(execFile);

export function explainAttachmentFailure(error) {
  const messages = {
    12: `This Mod Manager adapter supports ChatGPT ${qualified.packageVersion}. The app package changed; install a compatible Mod Manager release. Saved mod data is preserved.`,
    14: "This app process does not match the installation profile or was open during installation. Quit and reopen ChatGPT normally to load Mod Manager.",
    15: "The ChatGPT runtime differs from the verified build. Native mods were not loaded. Install a compatible Mod Manager release; saved mod data is preserved.",
    18: `A compatible ChatGPT owner could not be found. This adapter supports ${qualified.packageVersion}. Check Doctor for app compatibility, or quit and reopen ChatGPT after installing an update.`,
  };
  return messages[error.code]
    ? Object.assign(new Error(messages[error.code], { cause: error }), {
        code: error.code,
      })
    : error;
}

// The version-qualified adapter is optional. Installation policy selects one
// profile and refuses processes that were already open during installation.
export async function attachNativeHost(directory, dataRoot, appPid) {
  const native = path.resolve(directory, "../native");
  try {
    await access(path.join(native, "adapter.dll"));
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  if (process.platform !== "win32") return;
  const { receipt } = await readActivationPolicy(native);
  if (path.resolve(receipt.dataRoot) !== path.resolve(dataRoot))
    throw Error("Native activation data does not match the installation.");
  // The authenticated runtime already owns this installation's data and UI.
  // A new dashboard backend need not resolve process ancestry again.
  try {
    return await connectService(dataRoot, appPid);
  } catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
  }
  const options = { windowsHide: true, timeout: 60000, maxBuffer: 64 * 1024 };
  const runAdapter = (args) =>
    run(path.join(native, "attach.exe"), args, options).catch((error) => {
      throw explainAttachmentFailure(error);
    });
  const { stdout } = await runAdapter([
    appPid ? "--target" : "--owner",
    String(appPid ?? process.pid),
  ]);
  const target = JSON.parse(stdout);
  if (
    !Number.isInteger(target.pid) ||
    target.pid <= 0 ||
    !Number.isInteger(target.thread) ||
    target.thread <= 0
  )
    throw Error("Invalid native target.");
  try {
    return await connectService(dataRoot, target.pid);
  } catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
  }
  await runAdapter([
    String(target.pid),
    String(target.thread),
    path.join(native, "adapter.dll"),
  ]);
  // A cold vendor update can initialize the native document and app runtime
  // after the first minute. The one-shot event task has a three-minute ceiling.
  const deadline = Date.now() + (appPid ? 120000 : 60000);
  let retryAt = Date.now() + 4000;
  while (Date.now() < deadline) {
    try {
      process.kill(target.pid, 0);
    } catch (error) {
      if (error.code === "ESRCH")
        throw Error("ChatGPT exited during native activation.");
      throw error;
    }
    try {
      return await connectService(dataRoot, target.pid);
    } catch (error) {
      if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
    }
    // Package activation can precede the app's JavaScript context. The
    // bootstrap is idempotent, so a bounded retry handles that startup race.
    if (appPid && Date.now() >= retryAt) {
      await runAdapter([
        String(target.pid),
        String(target.thread),
        path.join(native, "adapter.dll"),
      ]);
      retryAt = Date.now() + 4000;
    }
    await delay(100);
  }
  throw Object.assign(Error("The native host did not become ready."), {
    code: "NATIVE_START_TIMEOUT",
  });
}
