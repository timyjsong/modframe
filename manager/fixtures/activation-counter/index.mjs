export function activate({ settings, storage }) {
  if (settings.record) {
    const previous = storage.read() ?? { activations: 0 };
    storage.write({
      activations: previous.activations + 1,
      category: settings.category,
    });
  }
}
