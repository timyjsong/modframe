export const FRAME_MAX_BYTES = 1024 * 1024;
const encode = (value) => JSON.stringify(value) + "\n";
const fits = (text, limit) => Buffer.byteLength(text, "utf8") <= limit;

// Bound individual frames, not an entire read: pipes may combine several frames.
export function jsonLines(onMessage, limit = FRAME_MAX_BYTES) {
  let buffer = "";
  return (chunk) => {
    buffer += chunk;
    for (let end; (end = buffer.indexOf("\n")) >= 0;) {
      const line = buffer.slice(0, end + 1);
      buffer = buffer.slice(end + 1);
      if (!fits(line, limit)) throw Error("IPC frame exceeds the size limit.");
      onMessage(JSON.parse(line));
    }
    if (!fits(buffer, limit)) throw Error("IPC frame exceeds the size limit.");
  };
}

// Keep the caller's snapshot contract. Only the private pipe transport batches
// catalog collections, including an immutable snapshot captured by a mutation.
export function* responseFrames(id, value, limit = FRAME_MAX_BYTES) {
  const single = encode({ id, value });
  if (fits(single, limit)) {
    yield single;
    return;
  }
  if (!Array.isArray(value?.mods) || !Array.isArray(value?.issues))
    throw Error("Runtime response exceeds the size limit.");
  const header = encode({
    id,
    value: { ...value, mods: [], issues: [] },
    more: true,
  });
  if (!fits(header, limit))
    throw Error("Runtime response metadata exceeds the size limit.");
  yield header;
  for (const field of ["mods", "issues"]) {
    const prefix = JSON.stringify({ id, field }).slice(0, -1) + ',"items":[';
    const suffix = '],"more":true}\n';
    const overhead = Buffer.byteLength(prefix + suffix, "utf8");
    let items = [];
    let bytes = overhead;
    for (const item of value[field]) {
      const encoded = JSON.stringify(item) ?? "null";
      const size = Buffer.byteLength(encoded, "utf8");
      if (overhead + size > limit)
        throw Error("Runtime catalog entry exceeds the size limit.");
      if (bytes + size + (items.length ? 1 : 0) > limit) {
        yield prefix + items.join(",") + suffix;
        items = [];
        bytes = overhead;
      }
      bytes += size + (items.length ? 1 : 0);
      items.push(encoded);
    }
    if (items.length) yield prefix + items.join(",") + suffix;
  }
  yield encode({ id, complete: true });
}

export function collectResponse(entry, response) {
  if (response.error) throw Error(response.error);
  if (response.more === true) {
    if (Object.hasOwn(response, "value")) {
      if (
        entry.stream ||
        !Array.isArray(response.value?.mods) ||
        !Array.isArray(response.value?.issues)
      )
        throw Error("Invalid runtime response header.");
      entry.stream = response.value;
    } else {
      if (
        !entry.stream ||
        !["mods", "issues"].includes(response.field) ||
        !Array.isArray(response.items)
      )
        throw Error("Invalid runtime response collection.");
      for (const item of response.items)
        entry.stream[response.field].push(item);
    }
    return { done: false };
  }
  if (response.complete === true && !entry.stream)
    throw Error("Incomplete runtime response.");
  if (entry.stream && response.complete !== true)
    throw Error("Incomplete runtime response.");
  return {
    done: true,
    value: response.complete === true ? entry.stream : response.value,
  };
}
