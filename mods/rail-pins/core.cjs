/* Shared validation and pin operations. No dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RailPinsCore = api;
})(globalThis, function () {
  function pin(value) {
    if (!value || typeof value !== 'object') throw new Error('Invalid pin');
    const str = (name, max) => {
      if (typeof value[name] !== 'string' || value[name].length > max) throw new Error(`Invalid ${name}`);
      return value[name];
    };
    const kind = str('kind', 40), id = str('id', 300), hostId = str('hostId', 300);
    const title = str('title', 1000).trim() || 'Chat', path = str('path', 2000);
    if (!id || !kind || !/^\/(?!\/)[^\s\\]*$/.test(path) || /[\x00-\x1f]/.test(path)) throw new Error('Invalid chat route');
    return {key: JSON.stringify([kind, hostId, id]), kind, id, hostId, title, path};
  }
  function state(value) {
    if (value?.schema !== 1 || !Array.isArray(value.pins) || value.pins.length > 500) throw new Error('Unsupported pins file');
    const pins = value.pins.map(pin);
    if (new Set(pins.map(p => p.key)).size !== pins.length) throw new Error('Duplicate pins');
    return {schema: 1, revision: Number.isSafeInteger(value.revision) ? value.revision : 0, pins};
  }
  function apply(previous, op) {
    const pins = previous.pins.slice();
    if (op?.type === 'put') {
      const p = pin(op.pin), index = pins.findIndex(x => x.key === p.key);
      if (index < 0) { if (pins.length >= 500) throw new Error('Pin limit reached'); pins.push(p); }
      else pins[index] = p;
    } else if (op?.type === 'remove') {
      const index = pins.findIndex(p => p.key === op.key);
      if (index >= 0) pins.splice(index, 1);
    } else if (op?.type === 'move') {
      const index = pins.findIndex(p => p.key === op.key);
      if (index >= 0 && Number.isInteger(op.index)) {
        const [p] = pins.splice(index, 1);
        pins.splice(Math.max(0, Math.min(pins.length, op.index)), 0, p);
      }
    } else throw new Error('Unknown pin operation');
    return {schema: 1, revision: previous.revision + 1, pins};
  }
  return {pin, state, apply, empty: () => ({schema: 1, revision: 0, pins: []})};
});
