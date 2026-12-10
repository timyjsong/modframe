import { cp, mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import metadata from "./plugin.json" with { type: "json" };
import { verifyNodeRuntime } from "../scripts/node-runtime.mjs";

if (process.platform !== "win32")
  throw Error("Build the Windows archive on Windows.");
const root = fileURLToPath(new URL("../", import.meta.url));
const plugin = path.join(root, "dist/mod-manager/plugins/mod-manager");
await verifyNodeRuntime(path.join(plugin, "runtime"));
const built = JSON.parse(
  await readFile(path.join(plugin, "plugin.json"), "utf8"),
);
if (built.version !== metadata.version)
  throw Error("Rebuild Modframe before packaging this version.");
const dependencies = JSON.parse(
  await readFile(path.join(plugin, "dependencies.json"), "utf8"),
);
const notices = await readFile(path.join(plugin, "THIRD-PARTY-NOTICES.txt"));
if (!(await readFile(path.join(plugin, "ICON-NOTICES.txt"), "utf8")).trim())
  throw Error("Missing dashboard icon license notices.");
if (
  dependencies.noticesSha256 !==
  createHash("sha256").update(notices).digest("hex")
)
  throw Error(
    "Rebuild Modframe: bundled dependency notices do not match their inventory.",
  );
for (const file of ["THIRD-PARTY-NOTICES.txt", "MSVC-STL-LICENSE.txt"])
  if (!(await readFile(path.join(plugin, "native", file), "utf8")).trim())
    throw Error(`Missing native dependency notice: ${file}`);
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
    "THIRD-PARTY.md",
  ])
    await cp(path.join(root, item), path.join(staging, item), {
      recursive: true,
    });
  const license = await readFile(path.join(root, "LICENSE"));
  if (
    !license.toString("utf8").trim() ||
    !license.equals(await readFile(path.join(plugin, "LICENSE")))
  )
    throw Error(
      "Missing or mismatched project license. Rebuild before packaging.",
    );
  await writeFile(path.join(staging, "LICENSE"), license);
  await writeFile(
    path.join(staging, "README.txt"),
    [
      `Modframe ${metadata.version} for the ChatGPT Windows desktop app`,
      "Project license: Modframe Community License 1.0; see LICENSE.",
      "",
      "Extract this archive. Open PowerShell in the extracted folder and run:",
      "powershell -NoProfile -ExecutionPolicy Bypass -File .\\Install.ps1",
      "",
      "Quit and reopen ChatGPT using your usual Start entry or taskbar icon.",
      "Choose Explore > Modframe. Installation requires no administrator access.",
      "Third-party license texts and the bundled dependency inventory are included; see THIRD-PARTY.md.",
      "Includes a verified Node.js runtime. No separate Node installation or runtime download is needed.",
      "",
      "To remove: Modframe > Manager settings > Uninstall Modframe and all mods.",
      "Recovery if the page cannot open:",
      "powershell -NoProfile -ExecutionPolicy Bypass -File .\\Uninstall.ps1",
      "Offline diagnostics: powershell -NoProfile -ExecutionPolicy Bypass -File .\\Doctor.ps1",
      "",
      "Removal deletes this manager's mods, library, settings and saved mod data.",
      "ChatGPT chats, other plugins, shortcuts and the vendor updater are not changed.",
      "",
    ].join("\r\n"),
  );
  const archive = path.join(output, `Modframe-${metadata.version}-windows.zip`);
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
  const checksum = createHash("sha256")
    .update(await readFile(archive))
    .digest("hex");
  await writeFile(
    archive + ".sha256",
    `${checksum}  ${path.basename(archive)}\n`,
  );
  console.log(archive);
} finally {
  if (path.dirname(staging) !== output)
    throw Error("Unexpected staging directory.");
  await rm(staging, { recursive: true, force: true });
}
