export function activate({ settings, storage, onCleanup }) {
  function tick() {
    const saved = storage.read() ?? { count: 0 };
    storage.write({ count: saved.count + 1, label: settings.label });
  }
  const timer = setInterval(tick, settings.interval);
  onCleanup(() => clearInterval(timer));
  tick();
}
