export const app = {
  chatRows:
    '[data-app-action-sidebar-thread-row], [data-sidebar-chatgpt-conversation-key], [data-sidebar-archive-chatgpt-id]',
  rail() {
    const rail = document.querySelector('[data-app-navigation-rail]');
    const button =
      rail?.querySelector('button[data-sidebar-destination="builtin:projects"]') ??
      rail?.querySelector('button[data-sidebar-destination]');
    let container = button?.closest('[data-appearance]');
    while (container && container.parentElement !== rail) container = container.parentElement;
    return button && container ? { rail, button, container } : null;
  },
  railButton(template, label) {
    const button = document.createElement('button');
    button.type = 'button';
    for (const attr of template.attributes) {
      if (
        [
          'class',
          'data-color',
          'data-variant',
          'data-squircle',
          'data-uniform',
          'data-size',
          'data-icon-size',
          'data-suppress-active-style',
        ].includes(attr.name)
      ) {
        button.setAttribute(attr.name, attr.value);
      }
    }
    button.setAttribute('aria-label', label);
    const inner = document.createElement('span');
    inner.className = template.firstElementChild?.className || '';
    button.append(inner);
    return button;
  },
};
