import { createSessionStatus } from './native-status.js';
import { openChatInHome } from './native-navigation.js';
import { fibers } from '../../framework/react-tree.js';
import model from './core.cjs';

export function activate({ app, storage, signal, showChatAction = true }) {
  if (window.__railPins) throw new Error('Standalone Rail Pins already owns this rail.');
  const ROW = '[data-app-action-sidebar-thread-row]';
  const CHAT = app.chatRows;
  const saved = storage.read();
  let state = saved === undefined ? model.empty() : model.state(saved);
  let rail,
    section,
    template,
    current,
    drag,
    menuChat,
    scheduled,
    fingerprint = '',
    disposed = false;
  let tooltipTimer,
    tooltipAnchor,
    tooltipLastClosed = -Infinity,
    tooltipClass;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const settling = new Map();
  // Projects uses dnd-kit's default sortable transition and a 6px pointer sensor.
  const transition = () => (motion.matches ? 'none' : 'transform 200ms ease');
  let internalCancel = false,
    suppressClickUntil = 0;
  let cursorCleanupUntil = 0,
    cursorCleanupTimer;
  const cleanedCursorStyles = new WeakSet();
  const {
    syncUnread,
    syncTitles,
    syncActivity,
    isUnread,
    isWorking,
    liveTitle,
    spinnerReady,
    updateActivityBadge,
    removeActivityBadge,
    clearBadges,
  } = createSessionStatus({
    getPins: () => state.pins,
    getTemplate: () => template,
    schedule,
    signal,
  });
  const on = (target, type, fn, options = {}) =>
    target.addEventListener(type, fn, { ...options, signal });
  const own = (node) => node instanceof Element && !!node.closest('[data-rail-pins-owned]');
  function readChat(node) {
    const row = node?.closest?.(CHAT);
    if (!row) return null;
    const d = row.dataset,
      content = row.matches(ROW) ? row : row.querySelector('[data-sidebar-cycle-item]') || row;
    const props = fibers(content);
    const link = row.matches('a[href]') ? row : row.querySelector('a[href]');
    const route =
      props.find((p) => typeof p.href === 'string' && p.href.startsWith('/'))?.href ||
      props.find((p) => typeof p.to === 'string' && p.to.startsWith('/'))?.to ||
      link?.getAttribute('href');
    const chatgpt = d.sidebarChatgptConversationKey || d.sidebarArchiveChatgptId;
    let kind = d.appActionSidebarThreadKind || (chatgpt ? 'chatgpt' : '');
    let id = d.appActionSidebarThreadId || chatgpt?.replace(/^chatgpt:conversation:/, '');
    const hostId =
      d.appActionSidebarThreadHostId ||
      (kind !== 'chatgpt' && props.find((p) => typeof p.hostId === 'string')?.hostId) ||
      '';
    let path = route;
    if (!path && kind === 'local' && id?.startsWith('local:'))
      path = '/local/' + encodeURIComponent(id.slice(6));
    // Other conversation kinds are accepted only when the app supplies their route.
    if (!kind || !id || !path) return null;
    if (hostId && hostId !== 'local') {
      const url = new URL(path, 'https://rail.invalid');
      url.searchParams.set('hostId', hostId);
      path = url.pathname + url.search + url.hash;
    }
    const title =
      d.appActionSidebarThreadTitle ||
      props.find((p) => typeof p.title === 'string')?.title ||
      link?.getAttribute('aria-label') ||
      content.getAttribute('aria-label') ||
      row.textContent.trim().split('\n')[0];
    try {
      return model.pin({ kind, id, hostId, title: title || 'Chat', path });
    } catch {
      return null;
    }
  }
  function menuSource(row) {
    const content = row?.matches(ROW)
      ? row
      : row?.querySelector('[data-sidebar-cycle-item]') || row;
    return fibers(content).find(
      (p) =>
        typeof p.getItems === 'function' ||
        (Array.isArray(p.items) &&
          p.items.some(
            (x) => x && typeof x.id === 'string' && ('message' in x || 'onSelect' in x),
          )),
    );
  }
  const has = (p) => state.pins.some((x) => x.key === p.key);
  function announce(text) {
    status.textContent = text;
  }
  function commit(op) {
    if (disposed) return false;
    try {
      const next = model.apply(state, op);
      storage.write(next);
      state = next;
      fingerprint = '';
      refresh();
      return true;
    } catch (error) {
      announce('Unable to save this pin.');
      return false;
    }
  }
  function toggle(p) {
    if (commit(has(p) ? { type: 'remove', key: p.key } : { type: 'put', pin: p }))
      announce(has(p) ? 'Pinned to left bar' : 'Unpinned from left bar');
  }
  async function navigate(p) {
    hideTooltip();
    try {
      if (!(await openChatInHome(p.path)) && !disposed)
        announce('Unable to open this chat. Home navigation is unavailable.');
    } catch {
      if (!disposed) announce('Unable to open this chat.');
    }
    if (!disposed) schedule();
  }
  function initials(title) {
    const words = title.match(/[\p{L}\p{N}]+/gu) || ['Chat'];
    return (
      words.length > 1 ? [...words[0]][0] + [...words[1]][0] : [...words[0]].slice(0, 2).join('')
    ).toLocaleUpperCase();
  }
  function makeButton(label) {
    const b = app.railButton(template, label);
    b.dataset.railPinsOwned = '';
    b.dataset.state = 'closed';
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') queueTooltip(b);
    });
    b.addEventListener('pointerleave', hideTooltip);
    b.addEventListener('focus', () => {
      if (b.matches(':focus-visible')) queueTooltip(b, true);
    });
    b.addEventListener('blur', hideTooltip);
    b.addEventListener('pointerdown', hideTooltip);
    return b;
  }
  function findTooltipClass() {
    if (tooltipClass) return tooltipClass;
    function find(rules) {
      for (const rule of rules) {
        if (
          /^\.Tooltip-[\w-]+$/.test(rule.selectorText || '') &&
          rule.style?.getPropertyValue('padding').includes('--tooltip-padding-block')
        )
          return rule.selectorText.slice(1);
        if (rule.cssRules) {
          const name = find(rule.cssRules);
          if (name) return name;
        }
      }
    }
    for (const sheet of document.styleSheets) {
      try {
        const name = find(sheet.cssRules);
        if (name) return (tooltipClass = name);
      } catch {}
    }
    return '';
  }
  function hideTooltip() {
    clearTimeout(tooltipTimer);
    tooltipTimer = null;
    if (!tooltip.hidden) tooltipLastClosed = performance.now();
    tooltip.hidden = true;
    if (tooltipAnchor) {
      tooltipAnchor.removeAttribute('aria-describedby');
      tooltipAnchor.dataset.state = 'closed';
    }
    tooltipAnchor = null;
  }
  function queueTooltip(button, immediate = false) {
    if (tooltipAnchor === button) return;
    hideTooltip();
    if (drag) return;
    tooltipAnchor = button;
    tooltipTimer = setTimeout(
      () => {
        if (
          disposed ||
          drag ||
          !button.isConnected ||
          !button.matches(immediate ? ':focus-visible' : ':hover')
        )
          return;
        // Reuse the loaded app's Tooltip class, including its theme and shape tokens.
        tooltip.className = findTooltipClass();
        tooltip.textContent = button.getAttribute('aria-label');
        tooltip.dataset.nativeStyle = String(!!tooltip.className);
        document.dispatchEvent(new CustomEvent('tooltip.open'));
        tooltipAnchor = button;
        button.setAttribute('aria-describedby', tooltip.id);
        button.dataset.state = 'delayed-open';
        tooltip.hidden = false;
        const r = button.getBoundingClientRect(),
          t = tooltip.getBoundingClientRect();
        tooltip.style.left = Math.max(15, Math.min(innerWidth - t.width - 15, r.right + 5)) + 'px';
        tooltip.style.top =
          Math.max(15, Math.min(innerHeight - t.height - 15, r.top + (r.height - t.height) / 2)) +
          'px';
      },
      immediate || performance.now() - tooltipLastClosed < 300 ? 0 : 150,
    );
  }
  function activeChatFromApp() {
    const row =
      document.querySelector(`${ROW}[data-app-action-sidebar-thread-active="true"]`) ||
      document.querySelector(
        '[data-sidebar-chatgpt-conversation-key] [aria-current="page"], [data-sidebar-archive-chatgpt-id][aria-current="page"]',
      );
    const active = readChat(row);
    // The memory router remains present when the wider chat list is collapsed.
    const location =
      template &&
      fibers(template)
        .map((p) => p.value?.location || p.location)
        .find((l) => typeof l?.pathname === 'string');
    if (!location) return active;
    const route = new URL(location.pathname + (location.search || ''), 'https://rail.invalid');
    const candidates = state.pins.filter((p) => new URL(p.path, route).pathname === route.pathname);
    const host = route.searchParams.get('hostId');
    if (
      active &&
      new URL(active.path, route).pathname === route.pathname &&
      (!host || host === active.hostId)
    )
      return active;
    if (!host && candidates.length === 1) return candidates[0];
    return candidates.find((p) => (p.hostId || 'local') === (host || 'local')) || null;
  }
  function draw() {
    // Keep the pressed DOM node alive until the browser has dispatched its click.
    if (!section || !template || drag?.own) return;
    const selected = current?.key;
    const signature = JSON.stringify([
      state.pins,
      state.pins.map(isUnread),
      state.pins.map(isWorking),
      spinnerReady(),
      selected,
      template.className,
    ]);
    if (signature === fingerprint) return;
    fingerprint = signature;
    const focused = document.activeElement;
    let list = section.querySelector('[role="group"]');
    if (!list) {
      const separator = document.createElement('div');
      separator.className = 'w-6 border-t border-default';
      separator.setAttribute('role', 'separator');
      list = document.createElement('div');
      list.className = 'flex flex-col items-center gap-2';
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', 'Pinned chats');
      section.append(separator, list);
    }
    const existing = new Map(
      [...list.querySelectorAll('[data-rail-pin]')].map((b) => [b.dataset.railPin, b]),
    );
    list.querySelector('[data-rail-pin-empty]')?.remove();
    for (const p of state.pins) {
      const label = `${p.title}${p.hostId && p.hostId !== 'local' ? ' · ' + p.hostId.replace('remote-ssh-codex-managed:', '') : ''}`;
      let b = existing.get(p.key);
      existing.delete(p.key);
      if (!b) {
        b = makeButton(label);
        b.dataset.railPin = p.key;
        const text = document.createElement('span');
        text.className = 'text-xs font-medium';
        text.setAttribute('aria-hidden', 'true');
        b.firstChild.append(text);
        const pin = () => state.pins.find((x) => x.key === b.dataset.railPin);
        b.addEventListener('click', (e) => {
          if (e.detail > 0 && Date.now() < suppressClickUntil) return;
          e.preventDefault();
          const p = pin();
          if (p) navigate(p);
        });
        b.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const p = pin();
          if (p) nativePinMenu(p, e);
        });
        b.addEventListener('keydown', (e) => {
          const p = pin();
          if (!p) return;
          if (e.key === 'Delete') {
            e.preventDefault();
            commit({ type: 'remove', key: p.key });
          } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
            e.preventDefault();
            nativePinMenu(p, e);
          } else if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
            e.preventDefault();
            commit({
              type: 'move',
              key: p.key,
              index: state.pins.indexOf(p) + (e.key === 'ArrowUp' ? -1 : 1),
            });
          }
        });
      }
      b.className = template.className;
      b.setAttribute('aria-label', label);
      b.firstChild.firstChild.textContent = initials(p.title);
      const working = isWorking(p);
      let dot = b.querySelector('[data-rail-pin-unread-dot]');
      // Working and unread share the native notification corner. Show one
      // visual at a time, retaining the app's underlying unread state.
      if (isUnread(p) && (!working || !spinnerReady())) {
        if (!dot) {
          dot = document.createElement('span');
          dot.dataset.railPinUnreadDot = '';
          dot.className = 'absolute end-0 top-0 pointer-events-none';
          dot.setAttribute('aria-hidden', 'true');
          const mark = document.createElement('span');
          mark.className = 'block size-2 shrink-0 rounded-full bg-accent';
          dot.append(mark);
          b.append(dot);
        }
        b.dataset.railPinUnread = 'true';
      } else {
        dot?.remove();
        b.removeAttribute('data-rail-pin-unread');
      }
      updateActivityBadge(b, working);
      if (working) {
        b.dataset.railPinWorking = 'true';
        b.setAttribute('aria-busy', 'true');
      } else {
        b.removeAttribute('data-rail-pin-working');
        b.removeAttribute('aria-busy');
      }
      const description = [working ? 'Working' : '', isUnread(p) ? 'Unread response' : '']
        .filter(Boolean)
        .join(' · ');
      if (description) b.setAttribute('aria-description', description);
      else b.removeAttribute('aria-description');
      if (tooltipAnchor === b && !tooltip.hidden) tooltip.textContent = label;
      b.toggleAttribute('data-selected', selected === p.key);
      if (selected === p.key) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
      const index = state.pins.indexOf(p);
      if (list.children[index] !== b) list.insertBefore(b, list.children[index] || null);
    }
    for (const b of existing.values()) {
      if (tooltipAnchor === b) hideTooltip();
      removeActivityBadge(b);
      b.remove();
    }
    if (focused?.isConnected && focused !== document.activeElement && section.contains(focused))
      focused.focus({ preventScroll: true });
    if (!state.pins.length) {
      const empty = makeButton('Pin current chat to left bar, or drag a chat here');
      empty.dataset.railPinEmpty = '';
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('width', '20');
      icon.setAttribute('height', '20');
      icon.setAttribute('viewBox', '0 0 20 20');
      icon.setAttribute('fill', 'none');
      icon.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(icon.namespaceURI, 'path');
      path.setAttribute('d', 'M7 3h6l-1 5 3 3v1H5v-1l3-3-1-5Zm3 9v5');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('stroke-linecap', 'round');
      icon.append(path);
      empty.firstChild.append(icon);
      empty.addEventListener('click', () => {
        if (current) toggle(current);
        else announce('Drag a chat here to pin it.');
      });
      list.append(empty);
    }
  }
  function refresh() {
    if (disposed) return;
    repairNativeCursor();
    const anchor = app.rail();
    if (!anchor) return;
    rail = anchor.rail;
    template = anchor.button;
    const { container } = anchor;
    if (!section?.isConnected || section.parentElement !== container) {
      clearBadges();
      section?.remove();
      section = document.createElement('section');
      section.dataset.railPinsOwned = '';
      section.dataset.railPinsSection = '';
      section.dataset.desktopModSection = 'rail-pins';
      section.className = 'flex shrink-0 flex-col items-center gap-2';
      section.setAttribute('aria-label', 'Pinned chats');
      container.append(section);
      fingerprint = '';
    }
    current = activeChatFromApp();
    const rows = [...document.querySelectorAll(CHAT)];
    syncUnread(rows);
    syncTitles();
    syncActivity();
    const visible = new Map(
      rows
        .map(readChat)
        .filter(Boolean)
        .map((p) => [p.key, p]),
    );
    for (const saved of state.pins) {
      const row = visible.get(saved.key),
        title = liveTitle(saved) || row?.title || saved.title,
        path = row?.path || saved.path;
      // The native state wins over stale row text. Persist only the changed
      // metadata so the latest name is also available immediately next launch.
      if (saved.title !== title || saved.path !== path) {
        commit({ type: 'put', pin: { ...saved, title, path } });
        return;
      }
    }
    draw();
    extendDropdown();
  }
  function schedule() {
    if (!disposed && !scheduled)
      scheduled = setTimeout(() => {
        scheduled = null;
        refresh();
      }, 100);
  }
  function label(item) {
    let value = item.nativeLabel || item.message?.defaultMessage || item.label || item.id || '';
    if (typeof value !== 'string') value = item.id || '';
    return value.replace(/\{(\w+)\}/g, (match, key) => String(item.messageValues?.[key] ?? match));
  }
  function nativeItems(items, actions) {
    return items.map((item) => {
      if (item.id) actions.set(item.id, item);
      let icon = item.nativeIcon || item.icon;
      try {
        if (typeof icon?.createElement === 'function')
          icon =
            'data:image/svg+xml;charset=utf-8,' +
            encodeURIComponent(new XMLSerializer().serializeToString(icon.createElement(document)));
      } catch {
        icon = undefined;
      }
      if (typeof icon !== 'string') icon = undefined;
      return {
        id: item.id,
        type: ['separator', 'radio'].includes(item.type) ? item.type : undefined,
        checked: item.type === 'radio' ? !!item.checked : undefined,
        label:
          item.type === 'separator'
            ? ''
            : (item.checked && item.type !== 'radio' ? '✓ ' : '') + label(item),
        icon,
        accelerator: item.accelerator,
        role: item.nativeRole,
        enabled: item.type !== 'label' && item.enabled !== false,
        submenu: item.submenu ? nativeItems(item.submenu, actions) : undefined,
      };
    });
  }
  function pinAction(p) {
    return {
      id: 'rail-pins-toggle',
      label: has(p) ? 'Unpin from left bar' : 'Pin to left bar',
      onSelect: () => {
        // The native menu can return after this activation has been replaced.
        if (!signal.aborted) toggle(p);
      },
    };
  }
  async function chatMenu(row, p, event, source) {
    try {
      await source.onBeforeOpen?.();
      const original = await (source.getItems?.() || source.items);
      if (disposed || !Array.isArray(original)) return;
      const items = original.slice(),
        index = items.findIndex((x) => /^(un)?pin[-_]/.test(x.id || ''));
      items.splice(index >= 0 ? index + 1 : 0, 0, {
        ...pinAction(p),
        icon: items[index]?.icon,
      });
      const actions = new Map(),
        entries = nativeItems(items, actions);
      const rect = row.getBoundingClientRect();
      const result = await window.electronBridge.showContextMenu(entries, {
        x: event.clientX ?? rect.left,
        y: event.clientY ?? rect.bottom,
      });
      const action = actions.get(result?.id);
      if (action?.enabled !== false && !action?.nativeRole) action?.onSelect?.();
    } catch (error) {
      announce(
        'This app version could not extend the menu. Drag the chat onto the left bar to pin it.',
      );
    }
  }
  async function nativePinMenu(p, event) {
    const rect = event.currentTarget?.getBoundingClientRect();
    try {
      const result = await window.electronBridge?.showContextMenu(
        [
          { id: 'open', label: 'Open chat' },
          { id: 'unpin', label: 'Unpin from left bar' },
        ],
        {
          x: event.clientX ?? rect?.left ?? 0,
          y: event.clientY ?? rect?.bottom ?? 0,
        },
      );
      if (disposed) return;
      if (result?.id === 'open') navigate(p);
      if (result?.id === 'unpin') commit({ type: 'remove', key: p.key });
    } catch (error) {}
  }
  function extendDropdown() {
    if (!menuChat) return;
    for (const menu of document.querySelectorAll('[role="menu"]')) {
      if (menu.querySelector('[data-rail-pins-menu]')) continue;
      const original = [...menu.querySelectorAll('[role="menuitem"]')].find((x) =>
        [x, ...x.querySelectorAll('span')].some((y) =>
          /^(Unpin|Pin)( chat)?$/i.test(y.textContent.trim()),
        ),
      );
      if (!original) continue;
      const p = menuChat,
        item = original.cloneNode(true);
      item.dataset.railPinsOwned = '';
      item.dataset.railPinsMenu = '';
      item.removeAttribute('id');
      item.removeAttribute('data-radix-collection-item');
      item.removeAttribute('aria-keyshortcuts');
      item.removeAttribute('data-highlighted');
      item.replaceChildren(
        document.createTextNode(has(p) ? 'Unpin from left bar' : 'Pin to left bar'),
      );
      item.tabIndex = 0;
      const select = (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(p);
        closeNativeMenu(menu);
      };
      item.addEventListener('click', select);
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') select(e);
      });
      item.addEventListener('pointermove', () => item.focus({ preventScroll: true }));
      on(
        menu,
        'keydown',
        (e) => {
          if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
          const entries = [...menu.querySelectorAll('[role="menuitem"]')].filter(
            (x) =>
              x.closest('[role="menu"]') === menu && x.getAttribute('aria-disabled') !== 'true',
          );
          const i = entries.indexOf(document.activeElement),
            next = entries[(i + (e.key === 'ArrowDown' ? 1 : entries.length - 1)) % entries.length];
          if (document.activeElement === item || next === item) {
            e.preventDefault();
            e.stopImmediatePropagation();
            next?.focus({ preventScroll: true });
          }
        },
        { capture: true },
      );
      original.after(item);
    }
  }
  function closeNativeMenu(menu) {
    // Close the owning native menu directly. Global Escape also controls Stop
    // response, so it must never be synthesized for a pin action.
    for (const p of fibers(menu)) {
      const value = p.value;
      if (typeof value?.onClose === 'function') {
        value.onClose();
        return;
      }
      if (typeof value?.open === 'boolean' && typeof value.onOpenChange === 'function') {
        value.onOpenChange(false);
        return;
      }
    }
  }
  function bounds(x, y, margin = 0) {
    const r = rail?.getBoundingClientRect();
    return r && x >= r.left - margin && x <= r.right + margin && y >= r.top && y <= r.bottom;
  }
  function repairNativeCursor() {
    if (disposed || Date.now() > cursorCleanupUntil || (drag && !drag.taken)) return;
    // Sidebar cancellation can leave its forbidden-drop component mounted even
    // though the DndContext has finished. Let that component's owner clean up;
    // never override cursor CSS or remove a React-owned element ourselves.
    for (const style of document.querySelectorAll('style')) {
      if (cleanedCursorStyles.has(style) || !style.textContent.includes('not-allowed')) continue;
      let globalCursor = false;
      try {
        globalCursor = [...style.sheet.cssRules].some(
          (r) =>
            r.selectorText?.replace(/\s/g, '') === 'html,body,body*' &&
            r.style?.getPropertyValue('cursor') === 'not-allowed',
        );
      } catch {}
      if (!globalCursor) continue;
      let inactive = false;
      for (const p of fibers(style)) {
        const value = p.value;
        if (value && typeof value === 'object' && 'active' in value && 'draggableNodes' in value) {
          if (value.active) return; // An actual app drag still owns this cursor.
          inactive = true;
        }
        if (inactive && typeof p.onDragCancel === 'function') {
          cleanedCursorStyles.add(style);
          try {
            p.onDragCancel({ active: { data: { current: null } } });
          } catch (error) {}
          break;
        }
      }
    }
  }
  function cancelNative() {
    internalCancel = true;
    // The native PointerSensor listens on its owner document for pointercancel.
    // Cancel that gesture without invoking the app's global Escape/Stop handler.
    try {
      (drag?.node?.ownerDocument || document).dispatchEvent(
        new PointerEvent('pointercancel', {
          pointerId: drag?.pointerId ?? 0,
          pointerType: 'mouse',
        }),
      );
    } finally {
      internalCancel = false;
    }
    // Run after React has committed cancellation, including a late drag-move
    // effect. The observer also covers a cursor component mounted just afterward.
    cursorCleanupUntil = Date.now() + 1000;
    clearTimeout(cursorCleanupTimer);
    cursorCleanupTimer = setTimeout(repairNativeCursor, 0);
  }
  function finishSettling() {
    for (const animation of settling.values()) animation.cancel();
    settling.clear();
  }
  function beginSort(d) {
    finishSettling();
    hideTooltip();
    d.entries = [...section.querySelectorAll('[data-rail-pin]')].map((node) => ({
      node,
      rect: node.getBoundingClientRect(),
    }));
    d.from = d.entries.findIndex((x) => x.node === d.node);
    d.index = d.from;
    d.scroll = section.parentElement;
    d.scrollTop = d.scroll.scrollTop;
    d.scale = d.node.getBoundingClientRect().height / d.node.offsetHeight || 1;
    d.node.dataset.railPinDragging = '';
    d.node.setAttribute('data-selected', '');
    d.node.style.position = 'relative';
    d.node.style.zIndex = '10';
  }
  function moveSort(d, e, over) {
    const entries = d.entries,
      source = entries[d.from],
      scroll = (d.scroll.scrollTop - d.scrollTop) * d.scale;
    const top = source.rect.top,
      height = source.rect.height;
    const dy = Math.max(
      entries[0].rect.top - top,
      Math.min(entries.at(-1).rect.top - top, e.clientY - d.y + scroll),
    );
    const center = top + height / 2 + dy;
    d.index = over
      ? entries.reduce(
          (best, entry, index) =>
            Math.abs(entry.rect.top + entry.rect.height / 2 - center) <
            Math.abs(entries[best].rect.top + entries[best].rect.height / 2 - center)
              ? index
              : best,
          d.from,
        )
      : d.from;
    const order = entries.slice();
    order.splice(d.from, 1);
    order.splice(d.index, 0, source);
    for (const entry of entries) {
      const node = entry.node,
        index = order.indexOf(entry);
      node.style.transition = node === d.node ? 'none' : transition();
      node.style.transform = `translate3d(0,${(node === d.node ? dy : entries[index].rect.top - entry.rect.top) / d.scale}px,0)`;
    }
    d.node.style.opacity = over ? '' : '0';
    if (over) ghost.hidden = true;
    else showGhost(d.p, e, source.rect, d.x - source.rect.left, d.y - source.rect.top);
  }
  function showGhost(p, e, rect, offsetX = 18, offsetY = 18) {
    if (ghost.dataset.key !== p.key) {
      const button = makeButton(p.title);
      button.removeAttribute('data-rail-pins-owned');
      button.tabIndex = -1;
      button.setAttribute('data-selected', '');
      const text = document.createElement('span');
      text.className = 'text-xs font-medium';
      text.textContent = initials(p.title);
      button.firstChild.append(text);
      ghost.replaceChildren(button);
      ghost.dataset.key = p.key;
    }
    ghost.hidden = false;
    ghost.style.left = e.clientX - offsetX + 'px';
    ghost.style.top = e.clientY - offsetY + 'px';
    if (rect) {
      ghost.firstChild.style.width = rect.width + 'px';
      ghost.firstChild.style.height = rect.height + 'px';
    }
  }
  function settlePositions(before) {
    for (const b of section.querySelectorAll('[data-rail-pin]')) {
      const old = before.get(b.dataset.railPin),
        now = b.getBoundingClientRect();
      if (!old || motion.matches || Math.abs(old.top - now.top) < 0.5) continue;
      const scale = now.height / b.offsetHeight || 1;
      const animation = b.animate(
        [
          { transform: `translateY(${(old.top - now.top) / scale}px)` },
          { transform: 'translateY(0)' },
        ],
        { duration: 200, easing: 'ease' },
      );
      settling.set(b, animation);
      animation.onfinish = () => {
        if (settling.get(b) === animation) settling.delete(b);
      };
    }
  }
  function resetDrag() {
    const previous = drag;
    drag = null;
    const before = new Map(
      (previous?.entries || []).map((x) => [
        x.node.dataset.railPin,
        x.node.getBoundingClientRect(),
      ]),
    );
    if (previous?.node) {
      try {
        previous.node.releasePointerCapture(previous.pointerId);
      } catch {}
    }
    rail?.removeAttribute('data-rail-pins-drop');
    ghost.hidden = true;
    for (const { node } of previous?.entries || []) {
      node.style.transition = 'none';
      node.style.transform = '';
      node.style.opacity = '';
      node.style.position = '';
      node.style.zIndex = '';
      node.removeAttribute('data-rail-pin-dragging');
    }
    if (previous?.moved) {
      if (previous.taken) suppressClickUntil = Date.now() + 400;
      fingerprint = '';
      draw();
      settlePositions(before);
    } else if (previous) {
      // A simple release must not replace the click target. Refresh after click.
      for (const animation of settling.values()) animation.play();
      schedule();
    }
  }
  on(
    window,
    'pointerdown',
    (e) => {
      cursorCleanupUntil = 0;
      clearTimeout(cursorCleanupTimer);
      if (drag) resetDrag();
      // Only suppress the browser's click from the drag, never a subsequent press.
      suppressClickUntil = 0;
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const button = e.target.closest('[data-rail-pin]'),
        row = e.target.closest(CHAT);
      const p = button ? state.pins.find((x) => x.key === button.dataset.railPin) : readChat(row);
      if (row) menuChat = p;
      else if (!own(e.target) && !e.target.closest('[role="menu"]')) menuChat = null;
      if (!p || !rail) return;
      if (!button) {
        if (e.target.closest('input,textarea,[contenteditable="true"]')) return;
        const action = e.target.closest('button');
        if (action && action !== row?.querySelector('[data-thread-title]')?.closest('button'))
          return;
      }
      // A pin can be clicked during its settling animation. Freeze its visible
      // position through mouse-up so the browser still delivers the click.
      for (const animation of settling.values()) animation.pause();
      hideTooltip();
      drag = {
        p,
        own: !!button,
        node: button,
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        taken: !!button,
      };
      // Let a normal press retain native button focus/click behavior. Capture only
      // once movement actually activates a drag.
    },
    { capture: true },
  );
  on(
    window,
    'pointermove',
    (e) => {
      // Also cover hover exits caused by DOM/layout changes during navigation.
      if (tooltipAnchor && !tooltipAnchor.contains(e.target)) hideTooltip();
      if (!drag || e.pointerId !== drag.pointerId) return;
      // A release outside the window or lost capture must not leave a drag armed.
      if (e.pointerType !== 'touch' && !(e.buttons & 1)) {
        resetDrag();
        return;
      }
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        if (drag.own) {
          beginSort(drag);
          try {
            drag.node.setPointerCapture(e.pointerId);
          } catch {}
        }
      }
      const over = bounds(e.clientX, e.clientY, drag.own ? 10 : 0);
      if (over && !drag.taken) {
        drag.taken = true;
        cancelNative();
      }
      if (drag.taken) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (drag.own) moveSort(drag, e, over);
        else showGhost(drag.p, e);
      }
      if (over && section?.parentElement) {
        const s = section.parentElement,
          r = s.getBoundingClientRect();
        if (e.clientY > r.bottom - 32) s.scrollTop += 12;
        else if (e.clientY < r.top + 32) s.scrollTop -= 12;
      }
    },
    { capture: true },
  );
  on(
    window,
    'pointerup',
    (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const d = drag,
        over = bounds(e.clientX, e.clientY, d.own ? 10 : 0);
      if (d.moved && (d.taken || over)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        suppressClickUntil = Date.now() + 400;
        if (!d.own) cancelNative();
        if (over) {
          const others = [...section.querySelectorAll('[data-rail-pin]')].filter(
            (b) => b.dataset.railPin !== d.p.key,
          );
          const index = d.own
            ? d.index
            : others.filter(
                (b) =>
                  e.clientY > b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2,
              ).length;
          if (!has(d.p)) commit({ type: 'put', pin: d.p });
          commit({ type: 'move', key: d.p.key, index });
          announce('Pinned to left bar');
        } else if (d.own) {
          commit({ type: 'remove', key: d.p.key });
          announce('Unpinned from left bar');
        }
      }
      resetDrag();
    },
    { capture: true },
  );
  on(
    window,
    'click',
    (e) => {
      if (e.detail > 0 && Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { capture: true },
  );
  on(
    window,
    'pointercancel',
    () => {
      if (!internalCancel) resetDrag();
    },
    { capture: true },
  );
  on(
    window,
    'lostpointercapture',
    (e) => {
      if (drag?.own && drag.moved && e.pointerId === drag.pointerId) resetDrag();
    },
    { capture: true },
  );
  on(window, 'blur', resetDrag);
  on(window, 'blur', hideTooltip);
  on(window, 'oai:dismiss-tooltips', hideTooltip);
  on(document, 'tooltip.open', hideTooltip);
  on(window, 'scroll', hideTooltip, { capture: true });
  on(window, 'resize', hideTooltip);
  on(window, 'message', (e) => {
    if (e.data?.type === 'navigate-to-route') schedule();
  });
  on(
    window,
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !internalCancel) {
        hideTooltip();
        resetDrag();
      }
    },
    { capture: true },
  );
  on(
    window,
    'contextmenu',
    (e) => {
      if (!showChatAction || !(e.target instanceof Element) || own(e.target)) return;
      const row = e.target.closest(CHAT),
        p = readChat(row);
      menuChat = p;
      if (!p) return;
      const source = menuSource(row);
      if (source && window.electronBridge?.showContextMenu) {
        e.preventDefault();
        e.stopImmediatePropagation();
        chatMenu(row, p, e, source);
      }
    },
    { capture: true },
  );
  on(
    window,
    'keydown',
    (e) => {
      if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
      const row = e.target?.closest?.(CHAT),
        p = readChat(row),
        source = menuSource(row);
      if (p && source && window.electronBridge?.showContextMenu) {
        e.preventDefault();
        e.stopImmediatePropagation();
        chatMenu(row, p, e, source);
      }
    },
    { capture: true },
  );
  const style = document.createElement('style');
  style.dataset.railPinsOwned = '';
  style.textContent = `
    [data-rail-pins-section]{padding-top:2px;padding-bottom:2px}
    [data-rail-pin]{touch-action:none}
    [data-rail-pin]:focus-visible{outline:2px solid var(--color-ring,var(--color-text-primary));outline-offset:2px}
    [data-rail-pins-ghost]{position:fixed;z-index:2147483646;pointer-events:none;opacity:.8}
    [data-rail-pins-tooltip]{position:fixed;z-index:2147483646;pointer-events:none;max-width:min(320px,calc(100vw - 30px))}
    [data-rail-pins-tooltip][data-native-style="false"]{padding:var(--tooltip-padding-block,5px) var(--tooltip-padding-inline,10px);border:1px solid var(--tooltip-border-color,transparent);border-radius:var(--tooltip-border-radius,8px);background:var(--tooltip-background-color,var(--color-surface-elevated-secondary));color:var(--tooltip-text-color,var(--color-text-primary));box-shadow:var(--tooltip-box-shadow);font-size:var(--tooltip-font-size,12px);font-weight:var(--tooltip-font-weight,430);line-height:var(--tooltip-line-height,1.4);overflow-wrap:break-word;text-align:center}
    [data-rail-pins-ghost][hidden],[data-rail-pins-tooltip][hidden]{display:none}
  `;
  const ghost = document.createElement('div');
  ghost.dataset.railPinsOwned = '';
  ghost.dataset.railPinsGhost = '';
  ghost.hidden = true;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  const tooltip = document.createElement('div');
  tooltip.dataset.railPinsOwned = '';
  tooltip.dataset.railPinsTooltip = '';
  tooltip.dataset.side = 'right';
  tooltip.dataset.defaultSideOffset = 'true';
  tooltip.dataset.state = 'delayed-open';
  tooltip.id = 'rail-pins-tooltip';
  tooltip.setAttribute('role', 'tooltip');
  tooltip.hidden = true;
  const status = document.createElement('span');
  status.dataset.railPinsOwned = '';
  status.className = 'sr-only';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  document.documentElement.append(style, ghost, tooltip, status);
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          !own(r.target instanceof Element ? r.target : r.target.parentElement) &&
          ([...r.addedNodes].some((n) => !own(n)) ||
            r.type === 'attributes' ||
            r.type === 'characterData' ||
            r.removedNodes.length),
      )
    )
      schedule();
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      'data-app-action-sidebar-thread-active',
      'data-app-action-sidebar-thread-title',
      'aria-current',
    ],
  });
  // Slow repair pass covers app subtree replacements and newly discovered sidebar rows.
  const timer = setInterval(refresh, 2500);
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      clearInterval(timer);
      clearTimeout(scheduled);
      clearTimeout(cursorCleanupTimer);
      observer.disconnect();
      hideTooltip();
      finishSettling();
      if (drag?.node?.hasPointerCapture(drag.pointerId))
        drag.node.releasePointerCapture(drag.pointerId);
      rail?.removeAttribute('data-rail-pins-drop');
      for (const element of [section, style, ghost, tooltip, status]) element?.remove();
      document.querySelectorAll('[data-rail-pins-menu]').forEach((item) => item.remove());
    },
    { once: true },
  );
  refresh();
}
