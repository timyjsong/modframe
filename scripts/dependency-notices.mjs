import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const normalize = (text) => text.replace(/\r\n/g, "\n").trimEnd() + "\n";
const digest = (text) => createHash("sha256").update(text).digest("hex");

// Use emitted bytes, not the whole dependency tree: build/test tools and
// tree-shaken modules are not redistributed in the application bundles.
export async function bundledDependencies(root, metafiles) {
  root = path.resolve(root);
  const lock = JSON.parse(
    await readFile(path.join(root, "package-lock.json"), "utf8"),
  );
  const locations = new Set();
  for (const metafile of metafiles)
    for (const output of Object.values(metafile.outputs))
      for (const [input, contribution] of Object.entries(output.inputs)) {
        if (
          !contribution.bytesInOutput ||
          !input.replaceAll("\\", "/").includes("node_modules/")
        )
          continue;
        let directory = path.dirname(path.resolve(root, input));
        while (directory !== root) {
          const relative = path.relative(root, directory).replaceAll("\\", "/");
          if (relative.startsWith("../") || path.isAbsolute(relative))
            throw Error("A bundled dependency is outside the checkout.");
          if (lock.packages[relative]) {
            locations.add(relative);
            break;
          }
          const parent = path.dirname(directory);
          if (parent === directory)
            throw Error("Cannot identify a bundled dependency.");
          directory = parent;
        }
        if (directory === root)
          throw Error(
            "A bundled dependency is missing from package-lock.json.",
          );
      }
  const dependencies = [];
  for (const location of [...locations].sort()) {
    const directory = path.join(root, location);
    const metadata = JSON.parse(
      await readFile(path.join(directory, "package.json"), "utf8"),
    );
    const locked = lock.packages[location];
    if (
      metadata.version !== locked.version ||
      !metadata.name ||
      typeof metadata.license !== "string"
    )
      throw Error(
        `Dependency metadata does not match the lockfile: ${location}`,
      );
    const files = (await readdir(directory, { withFileTypes: true }))
      .filter(
        (entry) =>
          entry.isFile() &&
          /^(licen[sc]e|copying|notice)(?:$|[.-])/i.test(entry.name),
      )
      .map((entry) => entry.name)
      .sort();
    if (!files.some((file) => /^(licen[sc]e|copying)(?:$|[.-])/i.test(file)))
      throw Error(
        `Missing upstream license text: ${metadata.name}@${metadata.version}`,
      );
    const notices = [];
    for (const file of files) {
      const text = normalize(
        await readFile(path.join(directory, file), "utf8"),
      );
      if (!text.trim())
        throw Error(`Empty upstream notice: ${metadata.name}/${file}`);
      notices.push({ file, sha256: digest(text), text });
    }
    dependencies.push({
      name: metadata.name,
      version: metadata.version,
      declaredLicense: metadata.license,
      location,
      integrity: locked.integrity,
      notices,
    });
  }
  return dependencies.sort((a, b) =>
    a.name < b.name
      ? -1
      : a.name > b.name
        ? 1
        : a.version.localeCompare(b.version),
  );
}

export async function writeDependencyNotices(root, destination, metafiles) {
  const dependencies = await bundledDependencies(root, metafiles);
  const sections = [
    "Third-party JavaScript notices",
    "Generated from the dependencies contributing bytes to this build. Do not edit by hand.",
    "These licenses apply to the named dependencies, not to Mod Manager's own code.",
  ];
  for (const dependency of dependencies) {
    sections.push(
      "",
      "=".repeat(72),
      `${dependency.name}@${dependency.version}`,
      `Package metadata license: ${dependency.declaredLicense}. Consult the upstream text below; metadata may be incomplete.`,
      `Package: https://www.npmjs.com/package/${dependency.name}/v/${dependency.version}`,
    );
    for (const notice of dependency.notices)
      sections.push("", `--- ${notice.file} ---`, notice.text);
  }
  const text = sections.join("\n") + "\n";
  await writeFile(path.join(destination, "THIRD-PARTY-NOTICES.txt"), text);
  await writeFile(
    path.join(destination, "dependencies.json"),
    JSON.stringify(
      {
        schema: 1,
        scope: "JavaScript dependencies contributing bytes to the built plugin",
        noticesSha256: digest(text),
        packages: dependencies.map(({ notices, ...dependency }) => ({
          ...dependency,
          notices: notices.map(({ text, ...notice }) => notice),
        })),
      },
      null,
      2,
    ) + "\n",
  );
  return dependencies;
}
