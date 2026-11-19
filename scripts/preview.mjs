import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const files = new Map([
  ['/', ['../dist/index.html', 'text/html']],
  ['/preview.js', ['../dist/preview.js', 'text/javascript']],
  ['/preview.css', ['../dist/preview.css', 'text/css']],
  ['/desktop-mods.js', ['../dist/desktop-mods.js', 'text/javascript']],
]);

export async function servePreview(port = 4173) {
  const server = createServer(async (request, response) => {
    const asset = files.get(request.url);
    if (!asset || request.method !== 'GET') {
      response.writeHead(404).end();
      return;
    }
    try {
      const content = await readFile(new URL(asset[0], import.meta.url));
      response
        .writeHead(200, {
          'Content-Type': asset[1] + '; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        .end(content);
    } catch {
      response.writeHead(503).end('Build the renderer with npm run build.');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await servePreview();
  console.log('Mods preview: http://127.0.0.1:' + server.address().port);
}
