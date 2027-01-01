export const mainTabPaths = ['/', '/input', '/calendar', '/statistics', '/settings'] as const;

export type TabSwipePoint = { x: number; y: number };

export function swipeTabDestination(path: string, start: TabSwipePoint, end: TabSwipePoint, elapsed: number, viewportWidth: number) {
  const index = mainTabPaths.findIndex((tab) => tab === path);
  if (index < 0 || elapsed > 1300 || elapsed < 0 || start.x < 22 || start.x > viewportWidth - 22) return undefined;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.6) return undefined;
  const next = index + (dx < 0 ? 1 : -1);
  return mainTabPaths[next];
}
