// CSS counters follow the visible rows as the app adds or reorders chats.
export function activate({ app, signal }) {
  const style = document.createElement('style');
  style.dataset.mod = 'sidebar-numbers';
  style.textContent = `
    body { counter-reset: desktop-mods-chat; }
    :is(${app.chatRows}) { counter-increment: desktop-mods-chat; }
    :is(${app.chatRows})::before {
      content: counter(desktop-mods-chat);
      margin-inline-end: .45em;
      font-variant-numeric: tabular-nums;
      opacity: .6;
    }`;
  document.head.append(style);
  signal.addEventListener('abort', () => style.remove(), { once: true });
}
