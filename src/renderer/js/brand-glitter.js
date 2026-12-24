// Canvas equivalent of the mane shader in sprite.js.
const fract = x => x - Math.floor(x);
function hash(x, y) {
  x = fract(x * 123.34);
  y = fract(y * 456.21);
  const dot = x * (x + 45.32) + y * (y + 45.32);
  return fract((x + dot) * (y + dot));
}

let density = 0;
let timer;
let canvas;
function draw() {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  const frame = ctx.createImageData(width, height);
  const seed = Math.random() * 137;
  for (let y = 0; y < height; y++) {
    const t = Math.max(0, (116 * y / height - 25) / 91);
    const crown = 1 - t * t * (3 - 2 * t);
    const b = Math.max(0, density - 1);
    const body = .046 * b * b * (3 - 2 * b);
    const chance = Math.max(body, .175 * crown * density);
    for (let x = 0; x < width; x++) {
      const star = hash(x + 3.1, y + 3.1) >= 1 - chance ? .63 + .25 * crown : 0;
      const tw = hash(x + seed, y + seed) >= 1 - .02 * crown * density ? .96 : 0;
      if (!star && !tw) continue;
      const i = (y * width + x) * 4;
      frame.data[i] = 255;
      frame.data[i + 1] = 242;
      frame.data[i + 2] = 247;
      frame.data[i + 3] = 255 * (star + tw) * Math.min(1, crown * 4 + body * 16);
    }
  }
  ctx.putImageData(frame, 0, 0);
}

function animate() {
  clearInterval(timer);
  if (!canvas || document.hidden) return;
  draw();
  if (document.documentElement.dataset.motion !== 'reduced' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    timer = setInterval(draw, 1000 / 12);
  }
}
document.addEventListener('visibilitychange', animate);
const resize = new ResizeObserver(() => {
  if (!canvas) return;
  canvas.width = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio));
  canvas.height = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
  animate();
});

export function setBrandGlitter(brand, amount) {
  density = amount;
  if (!density) {
    clearInterval(timer);
    resize.disconnect();
    canvas?.remove();
    canvas = null;
    return;
  }
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'brand-glitter';
    canvas.setAttribute('aria-hidden', 'true');
    brand.prepend(canvas);
    resize.observe(canvas);
  }
  animate();
}
