# Third-party components and provenance

These notices identify third-party material used to build or run Mod Manager. They do not license Mod Manager's own code. The project license remains a maintainer decision before public release.

## Bundled JavaScript

Each build writes these files inside `dist/mod-manager/plugins/mod-manager/`, which is also their location in the Windows archive:

- `THIRD-PARTY-NOTICES.txt`: complete license and NOTICE texts from the installed packages that contribute bytes to the emitted bundles.
- `dependencies.json`: package names, versions, package-metadata license declarations, lockfile integrity values and notice hashes. Paths are relative npm locations, never machine-specific paths.

The build derives this inventory from esbuild's output contribution metadata, including the Rail Pins renderer. It excludes dependencies used only by tests/build tools and modules that were eliminated from the output. Missing license text or installed versions that disagree with the lockfile stop the build. Updating dependencies requires reviewing their actual license texts and the generated inventory. Package metadata alone is not a license determination.

The reviewed JavaScript bundle for 0.18.1 contains:

| Package                          | Version | Upstream license evidence                                                                                                       |
| -------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `@modelcontextprotocol/ext-apps` | 1.7.5   | Its `LICENSE` describes the MCP Apache-2.0/MIT transition and includes both license texts. Its package metadata still says MIT. |
| `@modelcontextprotocol/sdk`      | 1.32.2  | MIT                                                                                                                             |
| `ajv`                            | 8.20.0  | MIT                                                                                                                             |
| `ajv-formats`                    | 3.0.1   | MIT                                                                                                                             |
| `fast-deep-equal`                | 3.1.3   | MIT                                                                                                                             |
| `fast-uri`                       | 3.1.9   | BSD-3-Clause, including prior uri-js attribution                                                                                |
| `json-schema-traverse`           | 1.0.0   | MIT                                                                                                                             |
| `zod`                            | 4.6.7   | MIT                                                                                                                             |
| `zod-to-json-schema`             | 3.25.2  | ISC                                                                                                                             |

The ext-apps text is preserved in full, including its documentation-specific statement; this distribution bundles library code and does not copy its documentation. See the [pinned upstream license](https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/LICENSE). Dependencies are bundled/transpiled/minified for the target environments; their source files are not patched. Existing source attribution comments are retained according to the bundler's legal-comment handling.

## Native adapter

- **V8 headers:** native builds use the exact headers recorded in `manager/native/qualified-build.json`. V8's full license is kept in `manager/native/THIRD-PARTY-NOTICES.txt` and copied to the plugin's `native/THIRD-PARTY-NOTICES.txt`. The reviewed version is [15.8.62.84](https://github.com/v8/v8/blob/15.8.62.84/LICENSE). We do not redistribute the host's V8/Chromium/Electron binaries.
- **Microsoft C++ Standard Library:** compiled adapter/helper code uses the Microsoft STL. Its Apache-2.0 WITH LLVM-exception text is in `licenses/MSVC-STL-LICENSE.txt`, copied to the plugin's `native/MSVC-STL-LICENSE.txt`. The notice was obtained from [Microsoft's fixed source revision](https://github.com/microsoft/STL/blob/1f6e5b16ec02216665624c1e762f3732605cf2b4/LICENSE.txt) (`vs-2022-17.14`), matching the license identifier in the build toolchain headers. SHA-256 of the stored file with LF line endings: `7c68a47568bd633f7a71ee5e2038660a2cc62ce8a5405999e2b69fab3f37469c`.
- **Microsoft runtime and Windows SDK:** the native build uses static release runtime linkage (`/MT`) and Windows system APIs. Build/release operators must use a properly licensed toolchain and observe its [redistributable-code terms](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files). The STL notice does not relicense Microsoft's other runtime/SDK components. No compiler, SDK, Windows DLL, debug runtime or separate VC redistributable installer is included in the archive.

## Node.js runtime copied during installation

The archive does not contain Node.js. Installation selects an existing compatible local runtime and copies both its executable and adjacent license text into the installed plugin's `runtime/` directory. The license includes that runtime distribution's own dependency notices. Both copies are hash-verified. Installation stops before changing plugin registration if the selected runtime lacks a nonempty license file; it does not substitute a notice from an unrelated Node version. The copied runtime is not automatically updated by ChatGPT's updater.

## Dashboard controls and original artwork

Version 0.18.2 replaces embedded host SVG copies with nine controls from [Lucide revision c7977adf07596b573bb01ff83e9c29501d1e341b](https://github.com/lucide-icons/lucide/tree/c7977adf07596b573bb01ff83e9c29501d1e341b/icons): `refresh-cw`, `settings`, `plus`, `ellipsis`, `search`, `chevron-down`, `chevron-left`, `activity` and `grid-2x2`. Their geometry is retained in `manager/ui/control-icons.mjs`; shared rendering supplies size, color, accessibility attributes and the original 24-unit canvas/2-unit rounded strokes. The complete upstream ISC license and inherited Feather MIT attribution are stored in `licenses/LUCIDE-LICENSE.txt` and included in every plugin build as `ICON-NOTICES.txt`. No icon package or additional runtime dependency is installed.

The Modules, Dock and Link artwork in `manager/ui/icons.mjs` and the Modules variations in `design/icon-catalog/modules.mjs` are original Mod Manager artwork, not traced or copied host assets. The local catalog uses these same vectors and control geometry. The maintainer selected the Open slot Modules variation for development build 0.18.4, retaining Original, Twin slots and Separated as saved alternatives. The project license remains undecided.

The native adapter still uses controls and styles supplied by the user's installed app at runtime; those components are not redistributed. The OpenAI/ChatGPT names identify the host application; the project is unofficial and does not claim endorsement. Selecting the project license and public branding does not override third-party terms.
