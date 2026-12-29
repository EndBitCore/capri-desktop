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
let frame;
let baseAlpha;
let sparkleRows;

// The stars stay fixed until the size or density changes. Only the sparks move.
function prepareFrame() {
  const { width, height } = canvas;
  frame = canvas.getContext('2d').createImageData(width, height);
  baseAlpha = new Uint8ClampedArray(width * height);
  sparkleRows = [];
  const b = Math.max(0, density - 1);
  const body = .046 * b * b * (3 - 2 * b);
  for (let y = 0; y < height; y++) {
    const t = Math.max(0, (116 * y / height - 25) / 91);
    const crown = 1 - t * t * (3 - 2 * t);
    const chance = Math.max(body, .175 * crown * density);
    const intensity = 255 * Math.min(1, crown * 4 + body * 16);
    if (crown > 0) sparkleRows.push({ y, threshold: 1 - .02 * crown * density, alpha: .96 * intensity });
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const i = index * 4;
      frame.data[i] = 255;
      frame.data[i + 1] = 242;
      frame.data[i + 2] = 247;
      if (hash(x + 3.1, y + 3.1) >= 1 - chance) {
        baseAlpha[index] = (.63 + .25 * crown) * intensity;
      }
      frame.data[i + 3] = baseAlpha[index];
    }
  }
}

function draw() {
  if (!frame) prepareFrame();
  const seed = Math.random() * 137;
  const { width, data } = frame;
  for (const { y, threshold, alpha } of sparkleRows) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const spark = hash(x + seed, y + seed) >= threshold ? alpha : 0;
      data[index * 4 + 3] = baseAlpha[index] + spark;
    }
  }
  canvas.getContext('2d').putImageData(frame, 0, 0);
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
new MutationObserver(animate).observe(document.documentElement, {
  attributes: true, attributeFilter: ['data-motion'],
});
const resize = new ResizeObserver(() => {
  if (!canvas) return;
  frame = null;
  canvas.width = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio));
  canvas.height = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
  animate();
});

export function setBrandGlitter(brand, amount) {
  if (canvas && density === amount) return;
  density = amount;
  frame = baseAlpha = sparkleRows = null;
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
