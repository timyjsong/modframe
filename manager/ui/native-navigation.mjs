// Optional presentation bridge. Without a qualified native adapter the dashboard
// keeps its embedded navigation, including diagnostics and removal.
export function connectNativeNavigation(dashboard, host = window) {
  let port, unsubscribe;
  const disconnect = () => {
    unsubscribe?.();
    port?.close();
    port = null;
    dashboard.connectNavigation(null);
  };
  const connect = (event) => {
    if (event.source !== host.parent) return;
    if (event.data?.type === "mod-manager-page-relay-v1:probe") {
      host.parent.postMessage({ type: "mod-manager-page-relay-v1:ready" }, "*");
      return;
    }
    if (
      event.data?.type !== "mod-manager-page-relay-v1" ||
      event.ports.length !== 1
    )
      return;
    disconnect();
    port = event.ports[0];
    const publish = () =>
      port?.postMessage({ type: "model", ...dashboard.model() });
    unsubscribe = dashboard.subscribe(publish);
    port.onmessage = ({ data }) => {
      if (data?.type === "navigate") dashboard.navigate(data);
      else if (data?.type === "disconnect") disconnect();
    };
    dashboard.connectNavigation((destination) =>
      port?.postMessage({ type: "request-navigation", ...destination }),
    );
    publish();
  };
  host.addEventListener("message", connect);
  host.parent.postMessage({ type: "mod-manager-page-relay-v1:ready" }, "*");
  return () => {
    host.removeEventListener("message", connect);
    disconnect();
  };
}
