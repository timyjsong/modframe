import { cp, mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import metadata from "./plugin.json" with { type: "json" };

if (process.platform !== "win32")
  throw Error("Build the Windows archive on Windows.");
const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "outputs");
await mkdir(output, { recursive: true });
const staging = await mkdtemp(path.join(output, "package-"));
try {
  for (const item of [
    "Install.ps1",
    "Uninstall.ps1",
    "Doctor.ps1",
    "Restore.ps1",
    "manager/windows",
    "dist/mod-manager",
  ])
    await cp(path.join(root, item), path.join(staging, item), {
      recursive: true,
    });
  await writeFile(
    path.join(staging, "README.txt"),
    [
      `Mod Manager ${metadata.version} for the ChatGPT Windows desktop app`,
      "",
      "Extract this archive. Open PowerShell in the extracted folder and run:",
      "powershell -NoProfile -ExecutionPolicy Bypass -File .\\Install.ps1",
      "",
      "Quit and reopen ChatGPT using your usual Start entry or taskbar icon.",
      "Choose Explore > Mod Manager. Installation requires no administrator access.",
      "",
      "To remove: Mod Manager > Manager settings > Uninstall Mod Manager and all mods.",
      "Recovery if the page cannot open:",
      "powershell -NoProfile -ExecutionPolicy Bypass -File .\\Uninstall.ps1",
      "Offline diagnostics: powershell -NoProfile -ExecutionPolicy Bypass -File .\\Doctor.ps1",
      "",
      "Removal deletes this manager's mods, library, settings and saved mod data.",
      "ChatGPT chats, other plugins, shortcuts and the vendor updater are not changed.",
      "",
    ].join("\r\n"),
  );
  const archive = path.join(
    output,
    `ModManager-${metadata.version}-windows.zip`,
  );
  await promisify(execFile)(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; if(Test-Path -LiteralPath $env:MOD_MANAGER_PACKAGE_OUTPUT){Remove-Item -LiteralPath $env:MOD_MANAGER_PACKAGE_OUTPUT}; [IO.Compression.ZipFile]::CreateFromDirectory($env:MOD_MANAGER_PACKAGE_SOURCE,$env:MOD_MANAGER_PACKAGE_OUTPUT)",
    ],
    {
      windowsHide: true,
      env: {
        ...process.env,
        MOD_MANAGER_PACKAGE_SOURCE: staging,
        MOD_MANAGER_PACKAGE_OUTPUT: archive,
      },
    },
  );
  console.log(archive);
} finally {
  if (path.dirname(staging) !== output)
    throw Error("Unexpected staging directory.");
  await rm(staging, { recursive: true, force: true });
}
