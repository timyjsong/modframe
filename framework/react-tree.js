export function fiberNodes(node, limit = 100) {
  const found = [];
  let start = node?.[Object.keys(node || {}).find((k) => k.startsWith('__reactFiber'))],
    root = start;
  while (root?.return) root = root.return;
  if (root?.stateNode?.current && root !== root.stateNode.current) start = start.alternate || start;
  for (let f = start, i = 0; f && i < limit; f = f.return, i++) found.push(f);
  return found;
}
export const fibers = (node) =>
  fiberNodes(node)
    .map((f) => f.memoizedProps)
    .filter((p) => p && typeof p === 'object');
