import { applyTheme } from './themes.mjs';
import { FxLayer } from './fx.js';
import { Voice } from './voice.js';

const host = window.wheel;
const stage = document.getElementById('stage');
const disc = document.getElementById('disc');
const sectors = document.getElementById('sectors');
const svg = document.getElementById('wheel');
const modeButton = document.getElementById('wheel-mode');
const core = document.getElementById('core');
const coreOutlines = core.querySelectorAll('.w-core-poly, .core-signal, .progress');
const count = document.getElementById('count');
const hint = document.getElementById('hint');
const status = document.getElementById('status');
const fx = new FxLayer(document.getElementById('effects'));
const voice = new Voice();
const NS = 'http://www.w3.org/2000/svg';
const C = 220, outer = 198, inner = 72;
const formats = [
  { id: 'png', label: 'PNG', ru: 'без потерь', en: 'lossless' },
  { id: 'webp', label: 'WEBP', ru: 'лёгкий', en: 'small' },
  { id: 'jpg', label: 'JPG', ru: 'фото', en: 'photo' },
  { id: 'pdf', label: 'PDF', ru: 'документ', en: 'document' },
  { id: 'avif', label: 'AVIF', ru: 'компакт', en: 'compact' },
  { id: 'zip', label: 'ZIP', ru: 'архив', en: 'archive' },
];
let actions = [];
let targets = [];
let closing = 0;
let idleHint = '';
let hot = null;
let russian = true;
let capri = true;
let still = false;
let fileMode = false;
let converting = false;
let effectsTimer = 0;

function polar(angle, radius) { return [C + radius * Math.sin(angle), C - radius * Math.cos(angle)]; }
function fitSectorText(group, midpoint) {
  const shape = group.querySelector('path');
  const title = group.querySelector('text:not(.sub)');
  const lines = [...title.querySelectorAll('tspan')];
  const sub = group.querySelector('.sub');
  const inside = element => {
    const box = element.getBBox(), pad = 5;
    return [box.x - pad, box.x + box.width + pad].every(x =>
      [box.y - pad, box.y + box.height + pad].every(y => shape.isPointInFill(new DOMPoint(x, y))));
  };
  for (let size = capri ? 19 : 17; size >= 12; size -= .5) {
    title.style.fontSize = `${size}px`;
    sub.style.fontSize = `${Math.max(12, Math.min(14, size - 4))}px`;
    for (const radius of [142, 150, 134, 158, 126]) {
      const [x, y] = polar(midpoint, radius), spacing = size + 4;
      lines.forEach((line, index) => {
        line.removeAttribute('dy');
        line.setAttribute('x', x);
        line.setAttribute('y', y + (index - lines.length / 2) * spacing);
      });
      sub.setAttribute('x', x);
      sub.setAttribute('y', y + lines.length * spacing / 2);
      if ([...lines, sub].every(inside)) return;
    }
  }
}
function fitHint() {
  hint.removeAttribute('textLength');
  hint.removeAttribute('lengthAdjust');
  if (hint.getComputedTextLength() > 104) {
    hint.setAttribute('textLength', '104');
    hint.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }
}
function draw() {
  sectors.replaceChildren();
  hot = null;
  const step = Math.PI * 2 / targets.length;
  const firstBoundary = capri ? 0 : -step / 2;
  const points = targets.map((_, index) => polar(firstBoundary + step * index, 68).join(',')).join(' ');
  for (const outline of coreOutlines) outline.setAttribute('points', points);
  targets.forEach((action, index) => {
    const midpoint = firstBoundary + step * (index + .5);
    const gap = capri ? .04 : .006;
    const a = midpoint - step / 2 + gap;
    const b = midpoint + step / 2 - gap;
    const group = document.createElementNS(NS,'g');
    group.classList.add('sector','action'); group.dataset.id = action.id;
    group.dataset.label = action.label;
    group.style.setProperty('--load', String(index));
    group.style.setProperty('--px', `${Math.sin(midpoint)*7}px`);
    group.style.setProperty('--py', `${-Math.cos(midpoint)*7}px`);
    const shape = document.createElementNS(NS,'path');
    if (capri) {
      const points = [polar(a, 76), polar(a, 192), polar(midpoint, 204), polar(b, 192), polar(b, 76)];
      shape.setAttribute('d', `M${points.join(' L')} Z`);
    } else {
      const [x0,y0] = polar(a,outer), [x1,y1] = polar(b,outer);
      const [x2,y2] = polar(b,inner), [x3,y3] = polar(a,inner);
      shape.setAttribute('d', `M${x0} ${y0} A${outer} ${outer} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${inner} ${inner} 0 0 0 ${x3} ${y3} Z`);
    }
    const [tx,ty] = polar(midpoint,(outer+inner)/2);
    const label = document.createElementNS(NS,'text');
    label.setAttribute('x', tx);
    const words = action.label.length > 10 ? action.label.split(' ') : [action.label];
    label.setAttribute('y', ty - (words.length > 1 ? 14 : 7));
    for (const [line, word] of words.entries()) {
      const span = document.createElementNS(NS, 'tspan');
      span.setAttribute('x', tx);
      if (line) span.setAttribute('dy', '17');
      span.textContent = word;
      label.append(span);
    }
    const sub = document.createElementNS(NS,'text'); sub.classList.add('sub'); sub.setAttribute('x',tx); sub.setAttribute('y',ty+(words.length > 1 ? 21 : 13)); sub.textContent=action.sub;
    group.append(shape,label,sub); sectors.append(group);
    fitSectorText(group, midpoint);
    document.fonts.ready.then(() => { if (group.isConnected) fitSectorText(group, midpoint); });
  });
  fitHint();
  document.fonts.ready.then(fitHint);
}

function sound(cue, options) {
  try { voice.play(cue, options); } catch { /* Audio may be unavailable. */ }
}

function lightning() {
  if (still) return;
  const bounds = svg.getBoundingClientRect();
  const at = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
  fx.bolt({ x: at.x - 100, y: 0 }, at, { life: 360, width: 3 });
  fx.crackle(at, { life: 400, radius: 32, count: 3 });
}

function refreshMode() {
  host.setFileMode(fileMode);
  targets = fileMode ? formats.map(format => ({ ...format, sub: russian ? format.ru : format.en })) : actions;
  modeButton.textContent = russian ? 'ФАЙЛЫ ⇄ ДЕЙСТВИЯ' : 'FILES ⇄ ACTIONS';
  modeButton.title = fileMode ? (russian ? 'Tab — действия' : 'Tab — actions') : (russian ? 'Tab — файлы' : 'Tab — files');
  modeButton.setAttribute('aria-pressed', String(fileMode));
  count.textContent = fileMode ? (russian ? 'ФАЙЛЫ' : 'FILES') : 'CAPRI';
  idleHint = fileMode ? (russian ? 'ФОРМАТ' : 'FORMAT') : (russian ? 'БЫСТРЫЙ ПУСК' : 'QUICK LAUNCH');
  hint.textContent = idleHint;
  status.textContent = '';
  draw();
}

function toggleMode() {
  if (converting || !stage.classList.contains('on')) return;
  fileMode = !fileMode;
  refreshMode();
  if (!still && disc.classList.contains('up')) disc.classList.add('turn');
  sound('bolt', { soft: true });
}

function close() {
  if (converting || !stage.classList.contains('on')) return;
  clearInterval(effectsTimer);
  stage.classList.remove('on'); stage.classList.add('off');
  sound('teleport-out');
  closing = setTimeout(() => { host.hide(); stage.classList.remove('off'); }, still ? 0 : 280);
}

host.onOpen(({ actions: next, lang, theme, motion, volume = 0.6 }) => {
  clearTimeout(closing);
  clearInterval(effectsTimer);
  actions = next;
  fileMode = false;
  russian = lang === 'ru';
  capri = applyTheme(theme) === 'capri';
  still = motion === 'reduced' || (motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.documentElement.dataset.motion = still ? 'reduced' : 'full';
  document.documentElement.lang = lang;
  voice.configure({ muted: volume <= 0, volume });
  disc.classList.remove('up', 'turn', 'bug', 'sweep');
  stage.classList.remove('off'); stage.classList.add('on');
  refreshMode();
  fx.resize(innerWidth, innerHeight);
  lightning();
  sound('bolt');
  if (!still) effectsTimer = setInterval(() => {
    if (converting || document.hidden) return;
    disc.classList.add('sweep');
    if (Math.random() < 0.45) disc.classList.add('bug');
  }, 4200);
});
host.onClose(close);

disc.addEventListener('animationend', ({ animationName }) => {
  if (animationName === 'd-in') disc.classList.add('up');
  if (animationName === 'page-turn') disc.classList.remove('turn');
  if (animationName === 'monitor-sweep') disc.classList.remove('sweep');
  if (animationName === 'bug') disc.classList.remove('bug');
});

function highlight(sector, event) {
  if (converting || hot === sector) return;
  hot?.classList.remove('hot');
  hot = sector;
  hot?.classList.add('hot');
  hint.textContent = hot?.dataset.label || idleHint;
  fitHint();
  if (hot) {
    sound('tick');
    if (!still && event) fx.crackle({ x: event.clientX, y: event.clientY }, { life: 220, radius: 16, count: 2 });
  }
}

async function select(id) {
  if (converting || !stage.classList.contains('on')) return;
  sound('blip');
  if (!fileMode) {
    const ran = await host.run(id).catch(() => false);
    if (ran) {
      clearInterval(effectsTimer);
      stage.classList.remove('on');
    } else sound('error');
    return;
  }
  converting = true;
  modeButton.disabled = true;
  core.classList.add('working');
  count.textContent = id.toUpperCase();
  hint.textContent = russian ? 'ОБРАБОТКА…' : 'PROCESSING…';
  status.textContent = hint.textContent;
  try {
    const result = await host.convert(id);
    refreshMode();
    if (result.canceled) return;
    count.textContent = result.written ? (russian ? 'ГОТОВО' : 'DONE') : (russian ? 'ОШИБКА' : 'FAILED');
    idleHint = result.failed ? (russian ? `СБОИ: ${result.failed}` : `FAILED: ${result.failed}`) : (russian ? `ФАЙЛОВ: ${result.written}` : `FILES: ${result.written}`);
    hint.textContent = idleHint;
    status.textContent = `${count.textContent}. ${idleHint}`;
    sound(result.written ? 'done' : 'error');
    if (result.written) lightning();
  } catch {
    refreshMode();
    count.textContent = russian ? 'ОШИБКА' : 'FAILED';
    status.textContent = count.textContent;
    sound('error');
  } finally {
    core.classList.remove('working');
    converting = false;
    modeButton.disabled = false;
  }
}

svg.addEventListener('pointermove', event => highlight(event.target.closest('.sector'), event));
svg.addEventListener('pointerleave', () => highlight(null));
modeButton.addEventListener('click', toggleMode);
svg.addEventListener('click', event => {
  if (event.button !== 0) return;
  const id=event.target.closest('.sector')?.dataset.id;
  if (id) select(id); else if (!fileMode) close();
});
// Right click is a no-op on the wheel; keep it open so the user can continue choosing.
document.addEventListener('contextmenu', event => event.preventDefault());
document.addEventListener('keydown', event => {
  if (event.key === 'Tab') {
    event.preventDefault();
    if (!event.repeat) toggleMode();
  } else if (event.key === 'Escape') close();
  else if (!event.repeat && /^[1-9]$/.test(event.key)) {
    const target = targets[Number(event.key) - 1];
    if (target) select(target.id);
  }
});
