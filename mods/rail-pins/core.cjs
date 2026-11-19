/* Shared validation and pin operations. No dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RailPinsCore = api;
})(globalThis, function () {
  const maxPins = 500;

  function pin(value) {
    if (!value || typeof value !== 'object') throw new Error('Invalid pin');

    function readString(name, maxLength) {
      const field = value[name];
      if (typeof field !== 'string' || field.length > maxLength) {
        throw new Error(`Invalid ${name}`);
      }
      return field;
    }

    const kind = readString('kind', 40);
    const id = readString('id', 300);
    const hostId = readString('hostId', 300);
    const title = readString('title', 1000).trim() || 'Chat';
    const path = readString('path', 2000);
    if (!id || !kind || !/^\/(?!\/)[^\s\\]*$/.test(path) || /[\x00-\x1f]/.test(path)) {
      throw new Error('Invalid chat route');
    }
    return { key: JSON.stringify([kind, hostId, id]), kind, id, hostId, title, path };
  }

  function state(value) {
    if (value?.schema !== 1 || !Array.isArray(value.pins) || value.pins.length > maxPins) {
      throw new Error('Unsupported pins file');
    }
    const pins = value.pins.map(pin);
    if (new Set(pins.map(item => item.key)).size !== pins.length) throw new Error('Duplicate pins');
    const revision = Number.isSafeInteger(value.revision) ? value.revision : 0;
    return { schema: 1, revision, pins };
  }

  function apply(previous, op) {
    const pins = previous.pins.slice();
    if (op?.type === 'put') {
      const item = pin(op.pin);
      const index = pins.findIndex(existing => existing.key === item.key);
      if (index >= 0) {
        pins[index] = item;
      } else {
        if (pins.length >= maxPins) throw new Error('Pin limit reached');
        pins.push(item);
      }
    } else if (op?.type === 'remove') {
      const index = pins.findIndex(p => p.key === op.key);
      if (index >= 0) pins.splice(index, 1);
    } else if (op?.type === 'move') {
      const index = pins.findIndex(p => p.key === op.key);
      if (index >= 0 && Number.isInteger(op.index)) {
        const [moved] = pins.splice(index, 1);
        const destination = Math.max(0, Math.min(pins.length, op.index));
        pins.splice(destination, 0, moved);
      }
    } else {
      throw new Error('Unknown pin operation');
    }
    return { schema: 1, revision: previous.revision + 1, pins };
  }

  return { pin, state, apply, empty: () => ({ schema: 1, revision: 0, pins: [] }) };
});
