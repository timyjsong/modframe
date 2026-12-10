import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
const result = await build({
  entryPoints: [
    fileURLToPath(new URL("design/icon-catalog/catalog.mjs", root)),
  ],
  bundle: true,
  write: false,
  format: "iife",
  target: "es2022",
});
const template = await readFile(
  new URL("design/icon-catalog/index.html", root),
  "utf8",
);
const license = await readFile(
  new URL("licenses/LUCIDE-LICENSE.txt", root),
  "utf8",
);
const html = template.replace(
  "/* CATALOG_SCRIPT */",
  () =>
    `/*! ${license.replaceAll("*/", "* /")} */\n` +
    result.outputFiles[0].text.replaceAll("</script", "<\\/script"),
);
const output = new URL("outputs/icon-catalog/", root);
await mkdir(output, { recursive: true });
await writeFile(new URL("index.html", output), html);
console.log(fileURLToPath(new URL("index.html", output)));
if (process.argv.includes("--serve")) {
  const server = createServer((request, response) => {
    if (request.url !== "/" && request.url !== "/index.html") {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(html);
  });
  server.listen(4174, "127.0.0.1", () =>
    console.log("Icon catalog: http://127.0.0.1:4174"),
  );
}
