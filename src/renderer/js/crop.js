'use strict';
const frame = document.getElementById('frame');
const image = document.getElementById('image');
const selection = document.getElementById('selection');
let rect = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
let start = null;
let ratio = 0;
function draw() {
  selection.style.left = `${rect.x * 100}%`;
  selection.style.top = `${rect.y * 100}%`;
  selection.style.width = `${rect.width * 100}%`;
  selection.style.height = `${rect.height * 100}%`;
}
function point(e) {
  const b = image.getBoundingClientRect();
  return { x: Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)), y: Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) };
}
frame.addEventListener('pointerdown', (e) => { start = point(e); frame.setPointerCapture(e.pointerId); rect = { ...start, width: 0, height: 0 }; draw(); });
frame.addEventListener('pointermove', (e) => {
  if (!start) return;
  const end = point(e);
  let w = Math.abs(end.x - start.x), h = Math.abs(end.y - start.y);
  if (ratio) {
    const pxRatio = image.clientWidth / image.clientHeight;
    h = Math.min(h, w * pxRatio / ratio);
    w = h * ratio / pxRatio;
  }
  rect = { x: end.x < start.x ? start.x - w : start.x, y: end.y < start.y ? start.y - h : start.y, width: w, height: h };
  draw();
});
frame.addEventListener('pointerup', () => { start = null; });
document.querySelectorAll('[data-ratio]').forEach((button) => button.addEventListener('click', () => {
  ratio = button.dataset.ratio === 'free' ? 0 : Number(button.dataset.ratio);
  document.querySelectorAll('[data-ratio]').forEach((b) => b.classList.toggle('active', b === button));
}));
document.getElementById('cancel').addEventListener('click', () => window.crop.reply(null));
document.getElementById('save').addEventListener('click', () => {
  if (rect.width > 0.005 && rect.height > 0.005) window.crop.reply(rect);
});
window.crop.onImage((data) => { image.src = data; draw(); });
window.crop.onTheme?.((theme) => {
  document.documentElement.dataset.theme = theme === 'nightcity' ? 'nightcity' : 'capri';
});
draw();
