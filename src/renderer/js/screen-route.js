// Prefer a physical jump through a shared horizontal edge. Other arrangements
// retain the existing portal transition instead of jumping into desktop gaps.
export function jumpRoute(screens, targetId, localY) {
  const here = screens?.list.find(d => d.id === screens.current);
  const there = screens?.list.find(d => d.id === targetId);
  if (!here || !there) return null;
  const side = Math.abs(here.x + here.w - there.x) <= 2 ? 1
    : Math.abs(there.x + there.w - here.x) <= 2 ? -1 : 0;
  const top = Math.max(here.y, there.y) + 90;
  const bottom = Math.min(here.y + here.h, there.y + there.h) - 90;
  if (!side || bottom <= top) return null;
  return { side, throughY: Math.max(top, Math.min(bottom, screens.origin.y + localY - 140)) - screens.origin.y };
}
