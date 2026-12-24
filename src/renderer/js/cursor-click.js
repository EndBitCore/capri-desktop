// Twenty 100px cels supplied by the user. Never takes mouse input.
export function installClickEffect(host, enabled, reduced) {
  const image = new Image();
  const pending = [];
  let ready = false;
  image.src = new URL('../../../assets/capri/cursor-click.webp', import.meta.url).href;
  image.addEventListener('load', () => {
    ready = true;
    for (const cmd of pending.splice(0)) show(cmd);
  }, { once: true });
  image.addEventListener('error', () => { pending.length = 0; }, { once: true });
  const show = cmd => {
    if (!enabled() || !image.naturalWidth) return;
    if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = `position:fixed;left:${cmd.x - 50}px;top:${cmd.y - 50}px;width:100px;height:100px;pointer-events:none;z-index:2147483647`;
    // Bound simultaneous effects during rapid clicking.
    const active = document.querySelectorAll('[data-click-effect]');
    if (active.length >= 12) active[0].remove();
    canvas.dataset.clickEffect = '';
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');
    const still = reduced.matches;
    const start = performance.now();
    const duration = still ? 150 : 480;
    const draw = now => {
      if (!canvas.isConnected) return;
      const progress = Math.max(0, now - start) / duration;
      if (progress >= 1 || !enabled()) { canvas.remove(); return; }
      const position = still ? 14 : 19 * (1 - (1 - progress) ** 1.25);
      const frame = Math.floor(position);
      const blend = position - frame;
      canvas.style.opacity = String(still ? .65 * (1 - progress) : 1 - progress ** 3);
      ctx.clearRect(0, 0, 100, 100);
      ctx.globalAlpha = 1 - blend;
      ctx.drawImage(image, frame * 100, 0, 100, 100, 0, 0, 100, 100);
      if (blend) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = blend;
        ctx.drawImage(image, (frame + 1) * 100, 0, 100, 100, 0, 0, 100, 100);
        ctx.globalCompositeOperation = 'source-over';
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    // Cleanup even if Chromium throttles animation while the desktop is locked.
    setTimeout(() => canvas.remove(), duration + 200);
  };
  host.onCommand(cmd => {
    if ((cmd.name !== 'cursorClick' && cmd.name !== 'cursorEffect') || !enabled()) return;
    if (!ready && !image.complete) {
      // The desktop watcher can report clicks as soon as the overlay starts.
      // Keep a short burst until the sprite is decoded instead of dropping it.
      if (pending.length >= 12) pending.shift();
      pending.push(cmd);
      return;
    }
    show(cmd);
  });
}
