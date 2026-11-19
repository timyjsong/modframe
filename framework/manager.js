import css from './manager.css';

export function mountManager(runtime, app, signal) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);

  const dialog = document.createElement('dialog');
  dialog.className = 'desktop-mods-panel';
  dialog.setAttribute('aria-labelledby', 'desktop-mods-heading');
  const heading = document.createElement('h2');
  heading.id = 'desktop-mods-heading';
  heading.textContent = 'Mods';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Done';
  close.addEventListener('click', () => dialog.close());
  const header = document.createElement('header');
  header.append(heading, close);
  const list = document.createElement('div');
  dialog.append(header, list);
  document.body.append(dialog);

  const controls = new Map();
  for (const mod of runtime.list()) {
    const row = document.createElement('label');
    const name = document.createElement('span');
    name.textContent = mod.name;
    const version = document.createElement('small');
    version.textContent = mod.version;
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', mod.name);
    const error = document.createElement('p');
    error.id = 'desktop-mods-error-' + mod.id;
    error.setAttribute('role', 'status');
    toggle.setAttribute('aria-describedby', error.id);
    toggle.addEventListener('change', () => {
      runtime.setEnabled(mod.id, toggle.checked);
      refresh();
    });
    row.append(name, version, toggle);
    list.append(row, error);
    controls.set(mod.id, { toggle, error });
  }

  function refresh() {
    for (const mod of runtime.list()) {
      const { toggle, error } = controls.get(mod.id);
      toggle.checked = mod.enabled;
      error.hidden = !mod.error;
      error.textContent = mod.error;
    }
  }

  let button, source;
  function mountButton() {
    const anchor = app.rail();
    if (!anchor) {
      button?.remove();
      return;
    }
    if (button?.parentElement === anchor.container && source === anchor.button) return;
    button?.remove();
    source = anchor.button;
    button = app.railButton(source, 'Mods');
    button.title = 'Mods';
    button.setAttribute('aria-haspopup', 'dialog');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('width', '20');
    icon.setAttribute('height', '20');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('aria-hidden', 'true');
    const sliders = document.createElementNS(icon.namespaceURI, 'path');
    sliders.setAttribute('d', 'M4 7h6m4 0h6M4 17h10m4 0h2M10 4v6m4-6v6M14 14v6m4-6v6');
    sliders.setAttribute('stroke-width', '1.5');
    sliders.setAttribute('stroke-linecap', 'round');
    icon.append(sliders);
    button.firstElementChild.append(icon);
    button.addEventListener('click', () => {
      refresh();
      dialog.showModal();
    });
    // Keep the manager accessible even when every mod is disabled.
    const contribution = anchor.container.querySelector(':scope > [data-desktop-mod-section]');
    anchor.container.insertBefore(button, contribution);
  }
  mountButton();
  const observer = new MutationObserver(mountButton);
  observer.observe(document.body, { childList: true, subtree: true });
  signal.addEventListener(
    'abort',
    () => {
      observer.disconnect();
      button?.remove();
      dialog.remove();
      style.remove();
    },
    { once: true },
  );
}
