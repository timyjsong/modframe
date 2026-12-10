const phases = new Set([
  "mod-import",
  "mod-activate",
  "native-ui-start",
  "native-ui-ready",
]);

export function validWorkerMessage(message) {
  if (!message || typeof message !== "object" || Array.isArray(message))
    return false;
  switch (message.type) {
    case "ready":
    case "active":
      return true;
    case "phase":
      return phases.has(message.phase);
    case "stopped":
    case "failed":
      return typeof message.error === "string";
    default:
      return false;
  }
}
