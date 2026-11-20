import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const server = new McpServer({ name: 'rail-entry', version: '0.1.0' });
const uri = 'ui://rail-entry/home.html';
const mimeType = 'text/html;profile=mcp-app';
// The build places both files in the installed plugin's dist directory.
const viewScript = readFileSync(path.join(__dirname, 'view.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Desktop Mods</title>
<main><h1>Desktop Mods</h1><p>Opening the plugin…</p></main><script>${viewScript}</script></html>`;

server.registerTool('open_mods', {
  title: 'Desktop Mods',
  description: 'Open the desktop mod framework test page.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  _meta: {
    ui: { resourceUri: uri, visibility: ['app'] },
    'openai/ui': { entrypoints: [{ type: 'global' }] }
  }
}, () => ({ content: [{ type: 'text', text: 'Desktop Mods' }] }));

server.registerResource('desktop-mods', uri, { mimeType }, () => ({
  contents: [{ uri, mimeType, text: html }]
}));

server.connect(new StdioServerTransport()).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
