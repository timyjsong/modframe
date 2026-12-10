import { copyFile, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const folders = await readdir(path.join(root, 'mods'), { withFileTypes: true });
const imports = ["import { start } from './framework/start.js';"];
const catalog = [];
for (const folder of folders
  .filter((entry) => entry.isDirectory())
  .sort((a, b) => a.name.localeCompare(b.name))) {
  const id = folder.name;
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('Invalid mod directory: ' + id);
  const manifest = JSON.parse(await readFile(path.join(root, 'mods', id, 'mod.json'), 'utf8'));
  if (
    manifest.id !== id ||
    typeof manifest.name !== 'string' ||
    !manifest.name.trim() ||
    typeof manifest.version !== 'string' ||
    !manifest.version.trim() ||
    typeof manifest.defaultEnabled !== 'boolean'
  )
    throw new Error('Invalid manifest for ' + id);
  const name = 'activate' + catalog.length;
  imports.push('import { activate as ' + name + " } from './mods/" + id + "/index.js';");
  catalog.push('{ ...' + JSON.stringify(manifest) + ', activate: ' + name + ' }');
}

async function buildRenderer(filename, storage) {
  await build({
    absWorkingDir: root,
    stdin: {
      contents: imports.join('\n') + '\nstart([' + catalog.join(',\n') + '], ' + storage + ');',
      resolveDir: root,
    },
    outfile: 'dist/' + filename,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    legalComments: 'inline',
    loader: { '.css': 'text' },
  });
}

await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: ['framework/dev-rail.js'],
    outfile: 'dist/dev-rail.js',
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
  }),
  buildRenderer('desktop-mods.js', 'window.localStorage'),
  buildRenderer('native-smoke.js', 'window.sessionStorage'),
]);

await Promise.all(
  ['index.html', 'preview.css', 'preview.js'].map((file) =>
    copyFile(path.join(root, 'preview', file), path.join(root, 'dist', file)),
  ),
);
