// Polling has at most one request in flight; never install a global mouse hook.
export function watchCursor({ read, onPoint, interval = 50, schedule = setTimeout, cancel = clearTimeout }) {
  let stopped = false, timer;
  const tick = async () => {
    try {
      const point = await read();
      if (!stopped && point) onPoint(point);
    } catch { /* A failed sample must not stop hover recovery. */ }
    finally { if (!stopped) timer = schedule(tick, interval); }
  };
  void tick();
  return () => { stopped = true; if (timer !== undefined) cancel(timer); };
}
