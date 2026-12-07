// Runs only inside the qualified primary renderer. Keep private host knowledge
// here, outside the dashboard and mod API. No files or host preferences change.
export async function installManagerPage() {
  const key = Symbol.for("mod-manager.native.page");
  if (window[key]) return;
  let require;
  for (const script of [...document.scripts].reverse()) {
    if (
      script.type !== "module" ||
      !script.src.startsWith(location.origin + "/")
    )
      continue;
    const module = await import(script.src);
    if (typeof module.__webpack_require__ === "function") {
      require = module.__webpack_require__;
      break;
    }
  }
  if (!require) throw Error("Native page runtime unavailable.");
  const signatures = {
    d1ji: ["rail-with-contextual-sidebar", "rail-only"],
    KXCj: ["composerAppSource", "mcp_servers"],
    R803: ["search", "title"],
    sGhZ: ["iconAssetSource", "isActive"],
    Xfch: ["threadWorkspace.layout.splitView", "showTabs"],
  };
  for (const [id, markers] of Object.entries(signatures))
    if (!markers.every((marker) => String(require.m[id]).includes(marker)))
      throw Error("Native page contract changed.");
  const React = require("zd8w"),
    jsx = require("ABep"),
    state = require("Q840");
  const router = require("Ywss"),
    familyKey = require("eWn8").ak;
  const layout = require("d1ji"),
    composer = require("KXCj");
  const routeValues = [
    [composer.o, true],
    [require("Xfch").PW, false],
    [require("Xfch").nq, false],
  ];
  const nativeHeader = require("R803").M,
    rows = require("sGhZ");
  const Scroll = require("Q3qt").U;
  const iconAssets = {
    assets: { 16: require("HhlU").t, 20: require("ltcD").m },
  };
  if (
    ![16, 20].every((size) =>
      iconAssets.assets[size]?.capabilities?.includes("icon"),
    )
  )
    throw Error("Native sidebar icon contract changed.");
  const rail = document.querySelector("[data-app-navigation-rail]");
  let fiber =
    rail?.[Object.keys(rail).find((name) => name.startsWith("__reactFiber"))];
  while (
    fiber &&
    !(
      typeof fiber.type === "function" &&
      String(fiber.type).includes("sidebarTriggerState:") &&
      String(fiber.type).includes("contextualNavigation:")
    )
  )
    fiber = fiber.return;
  const NativeNavigation = fiber?.type;
  if (
    !NativeNavigation ||
    !Object.getOwnPropertyDescriptor(jsx, "jsx")?.writable ||
    !Object.getOwnPropertyDescriptor(jsx, "jsxs")?.writable ||
    ![layout.MF, layout.ZH, composer.X].every(
      (definition) =>
        typeof definition?.[familyKey] === "function" &&
        Object.getOwnPropertyDescriptor(definition, familyKey)?.writable,
    ) ||
    !routeValues.every(
      ([definition]) =>
        typeof definition?.resolve === "function" &&
        Object.getOwnPropertyDescriptor(definition, "resolve")?.writable,
    )
  )
    throw Error("Native navigation contract changed.");

  const create = jsx.jsx,
    cleanups = [],
    listeners = new Set(),
    ports = new Map();
  const active = state.vP(layout.MF.scope, true),
    activeScopes = new Set();
  let stopped = false,
    model = { installed: [], page: "library", mod: null },
    currentRoute,
    navigate,
    observer;
  const route = "/mcp-app/mod-manager/open_mod_manager";
  const relayKey = "mod-manager-page-relay-v1";
  const isManager = (location) => location?.pathname === route;
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const send = (value) => {
    for (const { port } of ports.values()) port?.postMessage(value);
  };
  function destination(location) {
    const query = new URLSearchParams(location.search);
    return {
      page: query.get("page") || "library",
      mod: query.get("mod"),
      settings: query.get("settings") === "true",
    };
  }
  function go(value) {
    if (stopped || !navigate || !isManager(currentRoute)) return;
    if (
      !["library", "installed", "diagnostics", "manager-settings"].includes(
        value.page,
      )
    )
      return;
    const query = new URLSearchParams();
    if (value.page !== "library") query.set("page", value.page);
    if (typeof value.mod === "string" && /^[a-z][a-z0-9-]*$/.test(value.mod))
      query.set("mod", value.mod);
    if (value.settings && query.has("mod")) query.set("settings", "true");
    const search = query.size ? "?" + query : "";
    if (search !== currentRoute.search)
      navigate({ pathname: route, search }, { state: currentRoute.state });
    else send({ type: "navigate", ...destination(currentRoute) });
  }
  // The app's own state families remain the source of truth. Decorate only the
  // manager route/source, retain the original binding, and invalidate on teardown.
  function decorateFamily(definition, matches, value) {
    const original = definition[familyKey],
      cache = new WeakMap();
    const wrapped = function (...args) {
      const entry = original.apply(this, args);
      if (!matches(args[2])) return entry;
      activeScopes.add(args[0]);
      if (!cache.has(entry))
        cache.set(entry, {
          ...entry,
          value: state.un(definition.scope, ({ get }) =>
            get(active) ? value(get) : get(entry.value),
          ),
        });
      return cache.get(entry);
    };
    definition[familyKey] = wrapped;
    cleanups.push(() => {
      if (definition[familyKey] === wrapped) definition[familyKey] = original;
    });
  }
  try {
    decorateFamily(layout.MF, isManager, () => "rail-with-contextual-sidebar");
    decorateFamily(layout.ZH, isManager, (get) =>
      get(require("gbrq").rV) ? "rail-with-contextual-sidebar" : "rail-only",
    );
    decorateFamily(
      composer.X,
      (source) =>
        source?.server === "mod-manager" &&
        source?.pluginId === "mod-manager@desktop-mods",
      () => true,
    );
    function decorateRouteValue(definition, value) {
      const resolve = definition.resolve,
        atoms = new WeakMap();
      const wrapped = function (scope, chain) {
        const original = resolve.call(this, scope, chain);
        if (!isManager(scope.value)) return original;
        const appScope = chain.get(active.scope.id);
        if (!appScope) return original;
        activeScopes.add(appScope);
        if (!atoms.has(original))
          atoms.set(
            original,
            require("S20o").eU((get) =>
              get(active.resolve(appScope, chain)) ? value : get(original),
            ),
          );
        return atoms.get(original);
      };
      definition.resolve = wrapped;
      cleanups.push(() => {
        if (definition.resolve === wrapped) definition.resolve = resolve;
      });
    }
    for (const [definition, value] of routeValues)
      decorateRouteValue(definition, value);

    class PageBoundary extends React.Component {
      state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch() {
        queueMicrotask(() => window[key]?.dispose());
      }
      render() {
        return this.state.failed ? null : this.props.children;
      }
    }
    function Navigation() {
      const data = React.useSyncExternalStore(
        (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        () => model,
      );
      const [query, setQuery] = React.useState(null);
      const item = (label, page, mod = null) =>
        create(
          rows.jl,
          {
            label,
            iconAssetSource: iconAssets,
            isActive: data.page === page && (data.mod ?? null) === mod,
            to: { pathname: route, search: "" },
            onClick: (event) => {
              event.preventDefault();
              go({ page, mod });
            },
          },
          mod || page,
        );
      return create("div", {
        "data-mod-manager-navigation": true,
        className: "flex min-h-0 flex-1 flex-col select-none",
        children: create(Scroll, {
          header: create(nativeHeader, {
            title: "Mod Manager",
            search: {
              id: "mod-manager-installed-search",
              label: "Search installed mods",
              query,
              onQueryChange: setQuery,
            },
          }),
          children: create(rows.xw, {
            children: [
              create(
                rows.RQ,
                {
                  children: [
                    item("Library", "library"),
                    item("Diagnostics", "diagnostics"),
                  ],
                },
                "pages",
              ),
              create(
                rows.RQ,
                {
                  title: "Installed",
                  children: data.installed
                    .filter((mod) =>
                      mod.name
                        .toLowerCase()
                        .includes((query || "").toLowerCase()),
                    )
                    .map((mod) => item(mod.name, "library", mod.id)),
                },
                "installed",
              ),
            ],
          }),
        }),
      });
    }
    function Sidebar(props) {
      const location = router.zy(),
        navigateTo = router.Zp();
      React.useEffect(() => {
        if (!isManager(location)) return;
        currentRoute = location;
        navigate = navigateTo;
        model = { ...model, ...destination(location) };
        send({ type: "navigate", ...destination(location) });
        notify();
        return () => {
          if (currentRoute === location) {
            currentRoute = null;
            navigate = null;
          }
        };
      }, [location, navigateTo]);
      const enabled = React.useSyncExternalStore(
        (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        () => !stopped,
      );
      const ownPage = enabled && isManager(location);
      const navigation = create(
        NativeNavigation,
        ownPage
          ? {
              ...props,
              contextualNavigation: create(PageBoundary, {
                children: create(Navigation, {}),
              }),
            }
          : props,
        "navigation",
      );
      // The native plugin wrapper reserves an empty chat-toolbar inset. These
      // two presentation rules live only on our active route and use the
      // qualified shell's existing surface; they create no replacement chrome.
      return create(React.Fragment, {
        children: [
          navigation,
          ownPage
            ? create(
                "style",
                {
                  "data-mod-manager-page-style": true,
                  children: `[data-app-shell-frame] main:has([data-mcp-extension-surface]) { margin-top: 0; }
          [data-app-shell-frame] main:has([data-mcp-extension-surface]) > [class*="workspaceBody-"] { padding-top: 0; }`,
                },
                "page-style",
              )
            : null,
        ],
      });
    }
    // A single identity check in the native JSX runtime; unrelated elements and
    // props pass through unchanged. No React fibers, preferences or DOM are edited.
    const workspaceTypes = new WeakMap();
    for (const name of ["jsx", "jsxs"]) {
      const original = jsx[name];
      const wrapped = (type, props, ...rest) => {
        if (
          !stopped &&
          props?.view?.server === "mod-manager" &&
          props.view.pluginId === "mod-manager@desktop-mods" &&
          typeof type === "function"
        ) {
          if (!workspaceTypes.has(type))
            workspaceTypes.set(
              type,
              String(type).includes("showFloatingChat:") &&
                String(type).includes("mainToolbar:"),
            );
          if (workspaceTypes.get(type))
            props = { ...props, showFloatingChat: false, mainToolbar: null };
        }
        return original(
          !stopped && type === NativeNavigation ? Sidebar : type,
          props,
          ...rest,
        );
      };
      jsx[name] = wrapped;
      cleanups.push(() => {
        if (jsx[name] === wrapped) jsx[name] = original;
      });
    }

    // The resource runs in an iframe within an Electron webview. Transfer one
    // MessagePort through that parent; only the dashboard implements this protocol.
    // Messages carry navigation and public mod labels, never code or filesystem APIs.
    async function connect(view) {
      if (ports.has(view) || stopped) return;
      const connection = { port: null };
      ports.set(view, connection);
      try {
        await view.executeJavaScript(`(() => {
        const key = ${JSON.stringify(relayKey)};
        if (window[key]) return;
        let pending;
        const relay = (event) => {
          const frame = document.querySelector('iframe');
          if (event.data?.type === key && event.ports.length === 1) {
            pending?.close(); pending = event.ports[0];
            frame?.contentWindow.postMessage({ type: key + ':probe' }, '*');
          } else if (event.data?.type === key + ':ready' && event.source === frame?.contentWindow && pending) {
            frame.contentWindow.postMessage({ type: key }, '*', [pending]); pending = null;
          }
        };
        window[key] = relay; window.addEventListener('message', relay);
      })()`);
        if (stopped || !view.isConnected) return;
        const channel = new MessageChannel();
        connection.port = channel.port1;
        channel.port1.onmessage = ({ data }) => {
          if (stopped || !data || typeof data !== "object") return;
          if (
            data.type === "model" &&
            Array.isArray(data.installed) &&
            data.installed.length <= 1000
          ) {
            const installed = data.installed
              .filter(
                (mod) =>
                  mod &&
                  typeof mod.id === "string" &&
                  /^[a-z][a-z0-9-]*$/.test(mod.id) &&
                  typeof mod.name === "string" &&
                  mod.name.length <= 200,
              )
              .map(({ id, name }) => ({ id, name }));
            model = { ...model, installed };
            notify();
            if (!connection.ready && currentRoute)
              channel.port1.postMessage({
                type: "navigate",
                ...destination(currentRoute),
              });
            connection.ready = true;
          } else if (data.type === "request-navigation") go(data);
        };
        view.contentWindow.postMessage({ type: relayKey }, "*", [
          channel.port2,
        ]);
      } catch {
        ports.delete(view);
        connection.port?.close();
      }
    }
    const scan = () => {
      for (const view of document.querySelectorAll(
        'webview[title="Mod Manager"]',
      ))
        void connect(view);
      for (const [view, connection] of ports)
        if (!view.isConnected) {
          connection.port?.close();
          ports.delete(view);
        }
    };
    observer = new MutationObserver(scan);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["title"],
    });
    scan();
    window[key] = { dispose };
  } catch (error) {
    dispose();
    throw error;
  }
  function dispose() {
    if (stopped) return;
    stopped = true;
    observer?.disconnect();
    for (const scope of activeScopes) {
      try {
        let appScope = scope;
        while (appScope && appScope.token !== active.scope)
          appScope = appScope.parent;
        if (appScope?.token === active.scope)
          appScope.store.set(
            active.resolve(appScope, new Map([[active.scope.id, appScope]])),
            false,
          );
      } catch {
        /* A destroyed route cannot block the remaining cleanup. */
      }
    }
    for (const cleanup of cleanups.reverse()) {
      try {
        cleanup();
      } catch {
        /* Release the remaining owned hooks. */
      }
    }
    send({ type: "disconnect" });
    for (const { port } of ports.values()) port?.close();
    for (const view of ports.keys())
      void view
        .executeJavaScript(
          `(() => { const key = ${JSON.stringify(relayKey)}; window.removeEventListener('message', window[key]); delete window[key]; })()`,
        )
        .catch(() => {});
    ports.clear();
    notify();
    delete window[key];
  }
}
