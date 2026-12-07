import qualified from "./native/qualified-build.json" with { type: "json" };

// Use known failure codes, never raw helper output or old diagnostic files.
// A successful live snapshot takes precedence over a prior attachment failure.
export function hostHealth(snapshot, { nativeIncluded = false, failure } = {}) {
  const connected = snapshot.capabilities.includes("app.ui");
  const affectedMods = connected
    ? []
    : snapshot.mods
        .filter(
          (mod) =>
            mod.installed &&
            mod.enabled &&
            mod.capabilities?.includes("app.ui"),
        )
        .map((mod) => mod.id);
  const base = {
    testedAppVersion: nativeIncluded ? qualified.packageVersion : null,
    affectedMods,
  };
  const status = (code, title, detail, nextAction = "") => ({
    ...base,
    code,
    title,
    detail,
    nextAction,
  });
  if (connected)
    return status(
      "connected",
      "Connected to ChatGPT",
      "The native interface is available to installed mods.",
    );
  if (!nativeIncluded)
    return status(
      "not-included",
      "Native integration is not included",
      "This installation supports mods that do not change the ChatGPT interface.",
      "To use interface mods, install a compatible Windows release of Mod Manager. Saved mod data is retained.",
    );
  if (failure?.code === 12 || failure?.code === 15)
    return status(
      "incompatible",
      "ChatGPT compatibility update needed",
      "The app does not match this adapter's tested build. Native interface mods were not loaded; their saved data is retained.",
      "Install a compatible Mod Manager release, then quit and reopen ChatGPT normally.",
    );
  if (failure?.code === 14)
    return status(
      "profile-or-restart",
      "App connection needs attention",
      "The app was already open during installation, or this installation belongs to a different app profile.",
      "Quit and reopen ChatGPT normally. If this persists, check that Mod Manager is installed in this app profile.",
    );
  if (failure?.code === "NATIVE_START_TIMEOUT")
    return status(
      "timeout",
      "ChatGPT connection took too long",
      "Native interface mods did not become ready before the startup deadline. Saved mod data is retained.",
      "Quit and reopen ChatGPT normally when convenient. If this persists, run Doctor to investigate startup.",
    );
  return status(
    "unavailable",
    "ChatGPT integration is unavailable",
    "Mod Manager cannot confirm a native interface connection. Mods that need it cannot start; saved mod data is retained.",
    "Run Doctor to check app compatibility and installation. A normal quit and reopen may be needed after an installation update.",
  );
}
