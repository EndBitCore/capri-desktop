import { loadWindowCels } from './window-cels.mjs';

export function glitchSelection(bounds) {
  const frames = loadWindowCels(['open', 'window_glitch']);
  const lines = [];
  for (const rect of bounds.rects || [bounds]) {
    const left = Math.round(rect.x - rect.width / 2 - window.screenX);
    const top = Math.round(rect.y - window.screenY);
    const width = Math.round(rect.width);
    const height = Math.round(rect.bottom - rect.y);
    if (!(width > 0 && height > 0) || left >= innerWidth || top >= innerHeight ||
        left + width <= 0 || top + height <= 0 || width > innerWidth * 2 || height > innerHeight) continue;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    Object.assign(canvas.style, { position:'fixed', left:left+'px', top:top+'px', pointerEvents:'none', zIndex:9999 });
    const image = new Image();
    if (rect.png) image.src = 'data:image/png;base64,' + rect.png;
    lines.push({canvas, ctx:canvas.getContext('2d'), image});
    document.body.append(canvas);
  }
  if (!lines.length) return;
  const start = performance.now();
  let previous = -1;
  function draw(now) {
    const tick = Math.floor((now - start) / 42);
    if (tick >= 13) {
      for (const line of lines) line.canvas.remove();
      return;
    }
    requestAnimationFrame(draw);
    if (tick === previous) return;
    previous = tick;
    const cel = tick === 2 || tick === 4 ? frames.open[3] : frames.window_glitch[tick % 6];
    for (const {canvas, ctx, image} of lines) {
      const {width, height} = canvas;
      ctx.clearRect(0, 0, width, height);
      if (image.naturalWidth && tick < 9) {
        ctx.globalAlpha = Math.min(1, (9 - tick) / 5);
        for (let y = 0; y < height; y += 3) {
          const dx = Math.round((Math.random() - .5) * Math.min(16, width / 3));
          ctx.drawImage(image, 0, y * image.height / height, image.width, 3 * image.height / height, dx, y, width, 3);
        }
      }
      ctx.globalAlpha = Math.min(.78, (13 - tick) / 6);
      if (cel.naturalWidth) {
        // Sample inside the frame so its window border never surrounds a line.
        ctx.drawImage(cel, 12, 12, cel.width - 24, cel.height - 24, 0, 0, width, height);
      }
      ctx.fillStyle = tick % 4 ? '#ff0054' : '#26ff7a';
      ctx.fillRect(Math.random() * width * .7, Math.floor(Math.random() * height), width * .3, 1);
    }
  }
  draw(start);
}
