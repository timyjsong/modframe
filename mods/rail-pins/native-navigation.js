import { fiberNodes } from '../../framework/react-tree.js';

const HOME = 'builtin:home';

// Use the same destination-scoped visit that the app uses when opening a chat
// notification in Home. A route alone inherits the currently selected page.
// Discover the live navigation context by its contract, not bundled module IDs.
export async function openChatInHome(path) {
  const home = document.querySelector(`[data-sidebar-destination="${HOME}"]`);
  let navigation, router;
  for (const fiber of fiberNodes(home)) {
    for (let context = fiber.dependencies?.firstContext; context; context = context.next) {
      const value = context.memoizedValue;
      if (typeof value?.router?.navigate === 'function' && value.basename === '/')
        router ??= value.router;
      if (
        !Array.isArray(value?.roots) ||
        typeof value.active?.id !== 'string' ||
        typeof value.visit !== 'function' ||
        typeof value.createRoot !== 'function'
      )
        continue;
      navigation ??= value;
    }
  }
  // A changed host contract must not open the chat inside an unrelated page.
  if (!navigation || !router) return false;
  const target = navigation.roots.find((root) => root.destinationId === HOME) ??
    navigation.createRoot(HOME);
  if (target?.destinationId !== HOME) return false;
  await navigation.visit({ target, append: true }, () => router.navigate(path));
  return true;
}
