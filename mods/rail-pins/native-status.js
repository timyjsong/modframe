import { fiberNodes, fibers } from '../../framework/react-tree.js';

// Native activity and title subscriptions belong to one mounted mod instance.
export function createSessionStatus({ getPins, getTemplate, schedule, signal }) {
  const warned = new Set();
  function warnOnce(feature) {
    if (warned.has(feature)) return;
    warned.add(feature);
    console.warn('Rail Pins could not read native ' + feature + ' state.');
  }
  const unreadSources = new Map(),
    unreadSubscriptions = new Map(),
    unreadSites = new WeakMap();
  let unreadDiscovery,
    unreadRetryAt = 0;
  const titleSubscriptions = new Map();
  let titleCatalogSource, localTitleSource, titleCatalogSubscription;
  const activitySources = new Map(),
    activitySubscriptions = new Map(),
    activityRoots = new Map();
  const nativeSpinner = {};

  async function discoverUnreadRuntime() {
    if (
      unreadDiscovery ||
      Date.now() < unreadRetryAt ||
      (unreadSources.has('local') &&
        unreadSources.has('chatgpt') &&
        titleCatalogSource &&
        localTitleSource &&
        activitySources.size === 3 &&
        spinnerReady())
    )
      return;
    unreadRetryAt = Date.now() + 10000;
    unreadDiscovery = (async () => {
      let require;
      // Import only the running app's existing entry modules. ESM returns the
      // same cached runtime; nothing is patched or loaded from a remote source.
      for (const script of [...document.scripts].reverse()) {
        if (script.type !== 'module' || !script.src.startsWith(location.origin + '/')) continue;
        const module = await import(script.src);
        if (typeof module.__webpack_require__ === 'function') {
          require = module.__webpack_require__;
          break;
        }
      }
      if (!require || signal.aborted) return;
      const chains = [];
      for (const f of fiberNodes(getTemplate()))
        for (let dep = f.dependencies?.firstContext; dep; dep = dep.next)
          if (dep.memoizedValue instanceof Map && !chains.includes(dep.memoizedValue))
            chains.push(dep.memoizedValue);
      for (const [id, factory] of Object.entries(require.m || {})) {
        const source = String(factory);
        discoverActivity(require, id, source, chains);
        if (
          !titleCatalogSource &&
          ((source.includes('entriesByConversationId:new Map') &&
            source.includes('entriesByKey:new Map')) ||
            (source.includes('titleListeners:new Set') &&
              source.includes('ambiguousConversationIds:new Set')))
        ) {
          const exports = Object.values(require(id));
          for (const definition of exports) {
            if (
              !definition?.scope ||
              typeof definition.resolve !== 'function' ||
              definition.kind?.includes('family')
            )
              continue;
            const chain = chains.find((c) => c.get(definition.scope.id)?.store?.sub),
              scope = chain?.get(definition.scope.id);
            if (!scope) continue;
            try {
              const atom = definition.resolve(scope, chain),
                value = scope.store.get(atom);
              if (
                (value?.entriesByKey instanceof Map && Array.isArray(value.entries)) ||
                (Array.isArray(value?.keys) && typeof value.read === 'function')
              ) {
                // Recent hosts keep title-only notifications separate from the
                // catalog atom. Subscribe to both, using the host's own cleanup.
                const subscribeTitles = exports.find(
                  (value) =>
                    typeof value === 'function' &&
                    /titleListeners/.test(String(value)) &&
                    /\.add\(/.test(String(value)) &&
                    /\.delete\(/.test(String(value)),
                );
                titleCatalogSource = { scope, atom, subscribeTitles };
                break;
              }
            } catch (error) {
              warnOnce('title');
            }
          }
        }
        if (
          !localTitleSource &&
          source.includes('hasConversation:') &&
          source.includes('liveTitle:') &&
          source.includes('summaryTitle:')
        ) {
          const before = source.slice(0, source.indexOf('liveTitle:'));
          const exports = [...source.matchAll(/([\w$]+):(?:\(\)=>)?([\w$]+)(?=[,}])/g)];
          for (const definition of [...before.matchAll(/([\w$]+)=\(0,[\w$.]+\)\(/g)].reverse()) {
            const exported = exports.find((x) => x[2] === definition[1]);
            if (!exported) continue;
            const family = require(id)?.[exported[1]];
            if (family?.kind !== 'readable-family' || typeof family.resolve !== 'function')
              continue;
            const chain = chains.find((c) => c.get(family.scope?.id)?.store?.sub),
              scope = chain?.get(family.scope.id);
            if (scope) {
              localTitleSource = { family, chain, scope };
              break;
            }
          }
        }
        for (const [kind, marker] of [
          ['local', /fallbackRootUnread:/],
          ['chatgpt', /\.asyncStatus===[\w$.]+\.UNREAD/],
        ]) {
          if (unreadSources.has(kind)) continue;
          if (
            kind === 'local' &&
            (!source.includes('case"local"') || !source.includes('summary.hasUnreadTurn'))
          )
            continue;
          const match = marker.exec(source);
          if (!match) continue;
          const exports = [...source.matchAll(/([\w$]+):(?:\(\)=>)?([\w$]+)(?=[,}])/g)];
          const definitions = [
            ...source.slice(0, match.index).matchAll(/([\w$]+)=\(0,[\w$.]+\)\(/g),
          ].reverse();
          if (kind === 'chatgpt') {
            // The host may export a boolean wrapper after its nullable unread
            // selector. Do not mistake the later array activity family for it.
            definitions.unshift(
              ...source
                .slice(match.index)
                .matchAll(/([\w$]+)=\(0,[\w$.]+\)\([^=;]*=>!0===[\w$]+\(/g),
            );
          }
          for (const definition of definitions) {
            const exported = exports.find((x) => x[2] === definition[1]);
            if (!exported) continue;
            const family = require(id)?.[exported[1]];
            if (family?.kind !== 'readable-family' || typeof family.resolve !== 'function')
              continue;
            const chain = chains.find((c) => c.get(family.scope?.id)?.store?.sub),
              scope = chain?.get(family.scope.id);
            if (scope) {
              unreadSources.set(kind, { family, chain, scope });
              break;
            }
          }
        }
      }
      if (!signal.aborted) schedule();
    })();
    try {
      await unreadDiscovery;
    } catch (error) {
      warnOnce('unread');
    } finally {
      unreadDiscovery = null;
    }
  }
  function unreadSource(row) {
    const node = row.querySelector('[data-sidebar-cycle-item]') || row;
    const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const f of fiberNodes(node, 45)) {
      const p = f.memoizedProps;
      if (
        typeof f.type !== 'function' ||
        !p ||
        p.isUnread !== undefined ||
        p.statusState !== undefined
      )
        continue;
      if (!p.threadKey && !p.conversationId && !p.conversation?.id) continue;
      let index = unreadSites.get(f.type);
      if (index === undefined) {
        // Locate the hook feeding the named unread prop, without compiled
        // module IDs, export names, fixed hook offsets, or evaluated source.
        const source = String(f.type);
        let variable;
        if (p.threadKey) variable = source.match(/\bisUnread:([\w$]+)/)?.[1];
        else {
          const status = source.match(/\bstatusState:([\w$]+)/)?.[1];
          if (status)
            variable = source.match(
              new RegExp('\\b' + escape(status) + '=([\\w$]+)\\([^,()]+,([\\w$]+)\\)'),
            )?.[2];
        }
        if (!variable) continue;
        const call = source.match(
          new RegExp('\\b' + escape(variable) + '=\\(0,([\\w$]+\\.[\\w$]+)\\)\\('),
        );
        if (!call) continue;
        index =
          [
            ...source
              .slice(0, call.index + call[0].length)
              .matchAll(new RegExp('\\(0,' + escape(call[1]) + '\\)\\(', 'g')),
          ].length - 1;
        unreadSites.set(f.type, index);
      }
      const bindings = [];
      for (let hook = f.memoizedState; hook; hook = hook.next) {
        const v = hook.memoizedState;
        if (Array.isArray(v) && Array.isArray(v[1]) && v[1].length === 5 && v[1][1] instanceof Map)
          bindings.push(v);
      }
      const binding = bindings[index],
        family = binding?.[1]?.[3],
        chain = binding?.[1]?.[1],
        scope = chain?.get(family?.scope?.id);
      if (typeof family?.resolve !== 'function' || typeof scope?.store?.sub !== 'function')
        continue;
      // A matching visible row also verifies that the discovered hook returns
      // the same boolean as the app's own unread prop before using its family.
      const expected =
        fibers(node).find((p) => typeof p.statusState?.unread === 'boolean')?.statusState.unread ??
        fibers(node).find((p) => typeof p.isUnread === 'boolean')?.isUnread;
      if (
        typeof expected !== 'boolean' ||
        typeof binding[0]?.get !== 'function' ||
        binding[0].get() !== expected
      )
        continue;
      return { family, chain, scope };
    }
    return null;
  }
  function syncUnread(rows) {
    void discoverUnreadRuntime();
    const discovered = new Set();
    for (const row of rows) {
      const kind =
        row.dataset.appActionSidebarThreadKind ||
        (row.hasAttribute('data-sidebar-chatgpt-conversation-key') ||
        row.hasAttribute('data-sidebar-archive-chatgpt-id')
          ? 'chatgpt'
          : '');
      if (!kind || discovered.has(kind)) continue;
      const source = unreadSource(row);
      if (source) {
        unreadSources.set(kind, source);
        discovered.add(kind);
      }
    }
    for (const [key, subscription] of unreadSubscriptions)
      if (!getPins().some((p) => p.key === key)) {
        subscription.dispose();
        unreadSubscriptions.delete(key);
      }
    for (const p of getPins()) {
      const source = unreadSources.get(p.kind),
        existing = unreadSubscriptions.get(p.key);
      if (!source) continue;
      if (existing?.family === source.family && existing.scope === source.scope) continue;
      existing?.dispose();
      unreadSubscriptions.delete(p.key);
      let release, unsubscribe;
      try {
        const { family, scope, chain } = source,
          value = family.resolve(scope, chain, p.id);
        const store = value.store || scope.store,
          atom = value.atom || value.resolve(scope, chain);
        if (typeof store.get(atom) !== 'boolean') continue;
        const member = [...(scope.familyBindings?.get(family)?.values() || [])].find(
          (m) => m.value === value,
        );
        release = member?.disposal?.retain();
        unsubscribe = store.sub(atom, schedule);
        unreadSubscriptions.set(p.key, {
          family,
          scope,
          read: () => store.get(atom),
          dispose: () => {
            unsubscribe?.();
            release?.();
          },
        });
      } catch (error) {
        unsubscribe?.();
        release?.();
        warnOnce('unread');
      }
    }
  }
  function isUnread(p) {
    try {
      return unreadSubscriptions.get(p.key)?.read() === true;
    } catch (error) {
      warnOnce('unread');
      return false;
    }
  }
  const spinnerReady = () =>
    !!(nativeSpinner.Component && nativeSpinner.createElement && nativeSpinner.createRoot);
  function discoverActivity(require, id, source, chains) {
    try {
      // Use the running app's LoadingIndicator, including its SVG, focus/visibility
      // handling and reduced-motion animation. No bundled React or copied icon.
      if (
        !nativeSpinner.Component &&
        source.includes('"data-loading-indicator"') &&
        source.includes('motion-safe:animate-spin')
      ) {
        nativeSpinner.Component = Object.values(require(id)).find(
          (value) =>
            typeof value === 'function' &&
            String(value).includes('"data-loading-indicator"') &&
            String(value).includes('motion-safe:animate-spin'),
        );
      }
      if (
        !nativeSpinner.createElement &&
        /\.createElement=function/.test(source) &&
        /\.useState=function/.test(source)
      )
        nativeSpinner.createElement = require(id).createElement;
      if (!nativeSpinner.createRoot && /\.createRoot=function/.test(source))
        nativeSpinner.createRoot = require(id).createRoot;
      for (const [kind, marker] of [
        ['local', /hasInProgressOwnedWork:(?![!])/],
        ['waiting', /mcpServerElicitationKind:/],
        ['chatgpt', /working:"active-async-turn"/],
      ]) {
        if (activitySources.has(kind)) continue;
        if (
          kind === 'local' &&
          (!source.includes('latestTurnHasSystemError:') ||
            !source.includes('threadRuntimeStatus:'))
        )
          continue;
        if (
          kind === 'waiting' &&
          (!source.includes('pendingRequestType:') || !source.includes('blocking:!0'))
        )
          continue;
        const match = marker.exec(source);
        if (!match) continue;
        const exports = [...source.matchAll(/([\w$]+):(?:\(\)=>)?([\w$]+)(?=[,}])/g)];
        for (const definition of [
          ...source.slice(0, match.index).matchAll(/([\w$]+)=\(0,[\w$.]+\)\(/g),
        ].reverse()) {
          const exported = exports.find((x) => x[2] === definition[1]);
          if (!exported) continue;
          const family = require(id)?.[exported[1]];
          if (family?.kind !== 'readable-family' || typeof family.resolve !== 'function') continue;
          const chain = chains.find((c) => c.get(family.scope?.id)?.store?.sub),
            scope = chain?.get(family.scope.id);
          if (scope) {
            activitySources.set(kind, { family, chain, scope });
            break;
          }
        }
      }
    } catch (error) {
      warnOnce('activity');
    }
  }
  function syncActivity() {
    for (const [key, sub] of activitySubscriptions)
      if (!getPins().some((p) => p.key === key)) {
        sub.dispose();
        activitySubscriptions.delete(key);
      }
    for (const p of getPins()) {
      const source = activitySources.get(p.kind),
        waiting = p.kind === 'local' ? activitySources.get('waiting') : null;
      if (!source || (p.kind === 'local' && (!waiting || !p.id.startsWith('local:')))) continue;
      const existing = activitySubscriptions.get(p.key);
      if (existing?.source === source && existing.waiting === waiting) continue;
      existing?.dispose();
      activitySubscriptions.delete(p.key);
      const disposals = [];
      try {
        const parameter =
          p.kind === 'local'
            ? { conversationId: p.id.slice(6), hostId: p.hostId || 'local' }
            : [p.id];
        const bind = (source) => {
          const { family, scope, chain } = source,
            value = family.resolve(scope, chain, parameter);
          const store = value.store || scope.store,
            atom = value.atom || value.resolve(scope, chain);
          const member = [...(scope.familyBindings?.get(family)?.values() || [])].find(
            (m) => m.value === value,
          );
          const release = member?.disposal?.retain();
          if (release) disposals.push(release);
          disposals.push(store.sub(atom, schedule));
          return () => store.get(atom);
        };
        const read = bind(source),
          readWaiting = waiting ? bind(waiting) : null,
          value = read();
        if (
          p.kind === 'local'
            ? !['idle', 'loading', 'error'].includes(value)
            : !Array.isArray(value) || value.length !== 1
        )
          throw Error('Native activity selector shape changed');
        activitySubscriptions.set(p.key, {
          source,
          waiting,
          read: () => {
            // Native input/approval indicators take precedence over "Working".
            const pending = readWaiting?.();
            return p.kind === 'local'
              ? read() === 'loading' && !['input', 'approval'].includes(pending?.kind)
              : read()?.[0] === 'active';
          },
          dispose: () => {
            for (const fn of disposals.reverse()) fn();
          },
        });
      } catch (error) {
        for (const fn of disposals.reverse()) fn();
        warnOnce('activity');
      }
    }
  }
  function isWorking(p) {
    try {
      return activitySubscriptions.get(p.key)?.read() === true;
    } catch (error) {
      warnOnce('activity');
      return false;
    }
  }
  function removeActivityBadge(button) {
    const root = activityRoots.get(button);
    activityRoots.delete(button);
    root?.unmount();
    button.querySelector('[data-rail-pin-working-indicator]')?.remove();
  }
  function updateActivityBadge(button, working) {
    if (!working) {
      removeActivityBadge(button);
      return;
    }
    if (activityRoots.has(button) || !spinnerReady()) return;
    const badge = document.createElement('span');
    badge.dataset.railPinWorkingIndicator = '';
    badge.className = 'absolute -end-1 -top-1 flex pointer-events-none text-text/70';
    badge.setAttribute('aria-hidden', 'true');
    button.append(badge);
    try {
      const root = nativeSpinner.createRoot(badge, {
        onUncaughtError: () => {
          warnOnce('activity');
        },
      });
      activityRoots.set(button, root);
      // Native buttons autosize every descendant SVG unless it opts out. Keep
      // the sidebar spinner's own compact size using that built-in mechanism.
      root.render(
        nativeSpinner.createElement(
          'span',
          {
            className: 'contents',
            ref: (node) => {
              node?.querySelector('svg')?.setAttribute('data-no-autosize', '');
            },
          },
          nativeSpinner.createElement(nativeSpinner.Component, {
            className: 'icon-xs shrink-0',
          }),
        ),
      );
    } catch (error) {
      removeActivityBadge(button);
      warnOnce('activity');
    }
  }
  function syncTitles() {
    if (!getPins().length) {
      titleCatalogSubscription?.dispose();
      titleCatalogSubscription = null;
    } else if (titleCatalogSource && titleCatalogSubscription?.source !== titleCatalogSource) {
      titleCatalogSubscription?.dispose();
      titleCatalogSubscription = null;
      const source = titleCatalogSource;
      const disposals = [];
      try {
        disposals.push(source.scope.store.sub(source.atom, schedule));
        if (source.subscribeTitles) disposals.push(source.subscribeTitles(source.scope, schedule));
        titleCatalogSubscription = {
          source,
          read: () => source.scope.store.get(source.atom),
          dispose: () => {
            for (const dispose of disposals.reverse()) dispose();
          },
        };
      } catch (error) {
        for (const dispose of disposals.reverse()) dispose();
        warnOnce('title');
      }
    }
    for (const [key, sub] of titleSubscriptions)
      if (!getPins().some((p) => p.key === key)) {
        sub.dispose();
        titleSubscriptions.delete(key);
      }
    if (!localTitleSource) return;
    for (const p of getPins()) {
      if (p.kind !== 'local' || !p.id.startsWith('local:')) continue;
      const existing = titleSubscriptions.get(p.key),
        source = localTitleSource;
      if (existing?.source === source) continue;
      existing?.dispose();
      titleSubscriptions.delete(p.key);
      let release, unsubscribe;
      try {
        const { family, chain, scope } = source;
        // These native selectors take an explicit host, so identical IDs on
        // different machines never share a title subscription.
        const value = family.resolve(scope, chain, {
          hostId: p.hostId || 'local',
          threadId: p.id.slice(6),
        });
        const store = value.store || scope.store,
          atom = value.atom || value.resolve(scope, chain);
        const member = [...(scope.familyBindings?.get(family)?.values() || [])].find(
          (m) => m.value === value,
        );
        release = member?.disposal?.retain();
        unsubscribe = store.sub(atom, schedule);
        titleSubscriptions.set(p.key, {
          source,
          read: () => store.get(atom),
          dispose: () => {
            unsubscribe?.();
            release?.();
          },
        });
      } catch (error) {
        unsubscribe?.();
        release?.();
        warnOnce('title');
      }
    }
  }
  function liveTitle(p) {
    const valid = (value) =>
      typeof value === 'string' && value.trim() && value.trim().length <= 1000
        ? value.trim()
        : null;
    try {
      const local = titleSubscriptions.get(p.key)?.read();
      const title = valid(local?.liveTitle) || valid(local?.summaryTitle);
      if (title) return title;
      const catalog = titleCatalogSubscription?.read();
      const entries =
        catalog?.entries ?? catalog?.keys?.map((key) => catalog.read(key)).filter(Boolean);
      if (!Array.isArray(entries)) return null;
      const id = p.kind === 'local' ? p.id.replace(/^local:/, '') : p.id;
      const matches = entries.filter(
        (e) =>
          e.threadId === id &&
          (p.kind === 'chatgpt'
            ? e.sourceKind === 'chatgpt'
            : p.kind === 'local' && e.sourceKind !== 'chatgpt') &&
          (p.kind === 'local'
            ? e.hostId === (p.hostId || 'local')
            : !p.hostId || e.hostId === p.hostId),
      );
      return matches.length === 1 ? valid(matches[0].displayTitle) : null;
    } catch (error) {
      warnOnce('title');
      return null;
    }
  }
  signal.addEventListener(
    'abort',
    () => {
      for (const button of activityRoots.keys()) removeActivityBadge(button);
      for (const sub of activitySubscriptions.values()) sub.dispose();
      for (const sub of titleSubscriptions.values()) sub.dispose();
      for (const sub of unreadSubscriptions.values()) sub.dispose();
      titleCatalogSubscription?.dispose();
    },
    { once: true },
  );
  return {
    syncUnread,
    syncTitles,
    syncActivity,
    isUnread,
    isWorking,
    liveTitle,
    spinnerReady,
    updateActivityBadge,
    removeActivityBadge,
    clearBadges() {
      for (const button of activityRoots.keys()) removeActivityBadge(button);
    },
  };
}
