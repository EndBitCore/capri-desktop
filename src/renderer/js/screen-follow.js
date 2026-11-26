// Follow the pointer after it stays on the same other display. A transition is
// serialized so cursor polling cannot start several overlapping animations.
export function createScreenFollower({ screens, enabled, canMove, move, checks = 2, onError = () => {} }) {
  let target = null, count = 0, moving = false;
  return async (at) => {
    const state = screens();
    if (!enabled() || !state || state.list.length < 2 || at?.display == null || at.display === state.current) {
      target = null; count = 0; return;
    }
    if (!state.list.some(d => d.id === at.display)) return;
    count = target === at.display ? count + 1 : 1;
    target = at.display;
    if (count < checks || moving || !canMove()) return;
    moving = true;
    count = 0;
    try { await move(target); } catch (error) { onError(error); }
    finally { moving = false; target = null; count = 0; }
  };
}
