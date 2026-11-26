// Twenty 100px cels supplied by the user. Never takes mouse input.
export function installClickEffect(host) {
  const image = new Image();
  image.src = new URL('../../../assets/capri/cursor-click.webp', import.meta.url).href;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  host.onCommand(cmd => {
    if (cmd.name !== 'cursorClick' || !image.complete || !image.naturalWidth) return;
    if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = `position:fixed;left:${cmd.x - 50}px;top:${cmd.y - 50}px;width:100px;height:100px;pointer-events:none;z-index:2147483647;image-rendering:pixelated`;
    // Bound simultaneous effects during rapid clicking.
    const active = document.querySelectorAll('[data-click-effect]');
    if (active.length >= 12) active[0].remove();
    canvas.dataset.clickEffect = '';
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const start = performance.now();
    const duration = reduced.matches ? 160 : 600;
    const draw = now => {
      if (!canvas.isConnected) return;
      const elapsed = now - start;
      if (elapsed >= duration) { canvas.remove(); return; }
      const frame = reduced.matches ? 14 : Math.min(19, Math.floor(elapsed / duration * 20));
      ctx.clearRect(0, 0, 100, 100);
      ctx.drawImage(image, frame * 100, 0, 100, 100, 0, 0, 100, 100);
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    // Cleanup even if Chromium throttles animation while the desktop is locked.
    setTimeout(() => canvas.remove(), duration + 200);
  });
}
