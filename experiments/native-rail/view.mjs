import { App } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Desktop Mods', version: '0.1.0' });
app.connect().then(() => {
  document.querySelector('p').textContent = 'The native sidebar opened this plugin.';
}).catch(() => {
  document.querySelector('p').textContent = 'Could not connect to the desktop app.';
});
