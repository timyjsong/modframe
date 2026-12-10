# Third-party components and provenance

These notices identify third-party material used to build or run Modframe. Modframe's original code and artwork use the [Modframe Community License 1.0](LICENSE). That license does not replace or restrict third-party grants.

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

## Bundled Node.js runtime

Windows archives include the unmodified official Node.js 24.24.0 Windows x64 executable and its complete `LICENSE`, including upstream dependency notices, in the plugin's `runtime/` directory. The source is [Node's official release directory](https://nodejs.org/dist/v24.24.0/), checked against its [published SHA-256 list](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt). `manager/windows/node-runtime.json` pins the archive, executable and license digests; the same manifest ships as `runtime/runtime.json`. The reviewed executable also had a valid OpenJS Foundation Authenticode signature. No npm CLI, installer or host-app binary is redistributed.

`npm run runtime:prepare` acquires and verifies this runtime at build time. Builds/package creation recheck its bytes. Installation checks the bundled executable, license, manifest and actual runtime identity before changing registration, then verifies the installed copy. Users need no system Node installation or network runtime download. Modframe releases maintain this copy; ChatGPT updates do not. Doctor verifies installed bytes against their own release manifest and reports the version; it does not claim the version is the latest available. This runtime is separate from the host app's embedded Node/V8.

## Dashboard controls and original artwork

Version 0.18.2 replaces embedded host SVG copies with nine controls from [Lucide revision c7977adf07596b573bb01ff83e9c29501d1e341b](https://github.com/lucide-icons/lucide/tree/c7977adf07596b573bb01ff83e9c29501d1e341b/icons): `refresh-cw`, `settings`, `plus`, `ellipsis`, `search`, `chevron-down`, `chevron-left`, `activity` and `grid-2x2`. Their geometry is retained in `manager/ui/control-icons.mjs`; shared rendering supplies size, color, accessibility attributes and the original 24-unit canvas/2-unit rounded strokes. The complete upstream ISC license and inherited Feather MIT attribution are stored in `licenses/LUCIDE-LICENSE.txt` and included in every plugin build as `ICON-NOTICES.txt`. No icon package or additional runtime dependency is installed.

The Modules, Dock and Link artwork in `manager/ui/icons.mjs` and the Modules variations in `design/icon-catalog/modules.mjs` are original Modframe artwork, not copied host SVG assets. The local catalog uses these same vectors and control geometry. The maintainer selected Open slot for build 0.18.4; build 0.18.10 adds the manually constructed Connected slots SVG from the maintainer's reference. All saved alternatives remain available. These original assets use the project license.

The native adapter still uses controls and styles supplied by the user's installed app at runtime; those components are not redistributed. The OpenAI/ChatGPT names identify the host application; the project is unofficial and does not claim endorsement. Selecting the project license and public branding does not override third-party terms.
