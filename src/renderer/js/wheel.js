// (v108, made again in v114) Her converter's wheel (main/wheel.js, main/convert.js): files dragged with Ctrl held → the
// formats they can become, round the pointer → let go on one and she converts them next to the originals; let go in
// the middle (or anywhere else) and nothing happens. Her lightning strikes into it as it comes up, crackles along the
// slice you point at and hits again when it's done; now and then it glitches, as she does.

import { Voice } from './voice.js';
import { applyTheme } from './themes.mjs';

const W = window.wheel;
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const C = 220, R = 198, r = 70, GAP = 0.006; // centre, outer and inner radius (drawing units), the seam gap (radians)

const T = {
  ru: { cancel: 'Отпустите здесь —', cancel2: 'отмена', go: 'Отпустите →', unknown: 'Этот формат', unknown2: 'не знаю', mixed: 'Разные типы', mixed2: 'по одному', fail: 'Не вышло', files: (n) => `${n} ×` },
  en: { cancel: 'Let go here to', cancel2: 'cancel', go: 'Let go →', unknown: 'Unknown', unknown2: 'format', mixed: 'Mixed types', mixed2: 'one at a time', fail: 'Failed', files: (n) => `${n} ×` },
};
let t = T.ru;
let state = 'off'; // off | waiting | choosing | validating | working | done
let targets = [];
let formats = [];
let actions = [];
let side = 0; // 0 formats, 1 tools
let page = 0;
let requestId = 0;
let kind = null;
let hot = -1;
let count = 0;
let kindLabel = '';
let waitTimer = 0;
let bugTimer = 0;
let sweepTimer = 0;
let still = false;
let opening = 0;

const stage = $('stage');
const disc = $('disc');
disc.addEventListener('animationend', (e) => { if (e.animationName === 'd-in') disc.classList.add('up'); });
const core = $('core');
const display = (item) => typeof item === 'string' ? item.toUpperCase() : item.label;
const subtext = (item) => typeof item !== 'string' ? item.sub : item === 'pdf' ? 'DOC' : ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'opus'].includes(item) ? 'AUDIO' : ['mp4', 'webm', 'mkv', 'mov', 'avi'].includes(item) ? 'VIDEO' : item === 'gif' && kind === 'video' ? 'ANIM' : '';
function animateTurn() {
  if (still || !disc.classList.contains('up')) return;
  disc.classList.remove('turn');
  void disc.offsetWidth;
  disc.classList.add('turn');
  setTimeout(() => disc.classList.remove('turn'), 260);
}
function drawPageDots(pages) {
  const dots = $('page-dots');
  dots.replaceChildren();
  for (let i = 0; i < pages; i++) {
    const dot = document.createElement('i');
    dot.className = `page-dot${i === page ? ' on' : ''}`;
    dots.append(dot);
  }
}
function refreshSide() {
  const all = side ? actions : formats;
  const pages = Math.max(1, Math.ceil(all.length / 8));
  page = Math.min(page, pages - 1);
  targets = all.slice(page * 8, (page + 1) * 8);
  const mode = side ? (t === T.ru ? 'ИНСТРУМЕНТЫ' : 'TOOLS') : (t === T.ru ? 'ФОРМАТЫ' : 'FORMATS');
  $('mode-chip').textContent = mode;
  $('control-help').textContent = t === T.ru ? 'TAB — РЕЖИМ  ·  КОЛЕСО — СТРАНИЦА' : 'TAB — MODE  ·  WHEEL — PAGE';
  drawPageDots(pages);
  build();
  hot = -2;
  if (state === 'choosing') showHot(-1);
}
function flipSide() {
  if (state !== 'waiting' && state !== 'choosing') return;
  side = 1 - side;
  page = 0;
  refreshSide();
  animateTurn();
  sound('bolt');
}
function turnPage(delta) {
  if (state !== 'waiting' && state !== 'choosing') return;
  const all = side ? actions : formats;
  const pages = Math.max(1, Math.ceil(all.length / 8));
  if (pages === 1) return;
  page = (page + (delta > 0 ? 1 : -1) + pages) % pages;
  refreshSide();
  animateTurn();
}

const voice = new Voice();
const sound = (cue) => { try { voice.play(cue); } catch { /* silent */ } };

// Static technical marks around the dial make page movement and orientation easier to read.
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  const [x1, y1] = polar(a, i % 3 === 0 ? 202 : 205);
  const [x2, y2] = polar(a, 211);
  const line = document.createElementNS(NS, 'line');
  line.setAttribute('x1', x1); line.setAttribute('y1', y1);
  line.setAttribute('x2', x2); line.setAttribute('y2', y2);
  $('ticks').append(line);
}

function polar(a, rad) { return [C + rad * Math.sin(a), C - rad * Math.cos(a)]; }
function sectorPath(a0, a1) {
  const [x0, y0] = polar(a0, R), [x1, y1] = polar(a1, R), [x2, y2] = polar(a1, r), [x3, y3] = polar(a0, r);
  if (document.documentElement.dataset.theme === 'capri') {
    const mid = (a0 + a1) / 2;
    const [xm, ym] = polar(mid, R + 6);
    return `M${x0} ${y0} L${xm} ${ym} L${x1} ${y1} L${x2} ${y2} L${x3} ${y3} Z`;
  }
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0} ${y0} A${R} ${R} 0 ${big} 1 ${x1} ${y1} L${x2} ${y2} A${r} ${r} 0 ${big} 0 ${x3} ${y3} Z`;
}
function build() {
  const g = $('sectors');
  g.replaceChildren();
  const n = targets.length;
  const step = (Math.PI * 2) / n;
  targets.forEach((to, i) => {
    const a0 = i * step - step / 2 + GAP, a1 = (i + 1) * step - step / 2 - GAP;
    const s = document.createElementNS(NS, 'g');
    s.setAttribute('class', 'sector');
    if (typeof to !== 'string') s.classList.add('action');
    s.style.setProperty('--i', String(i));
    s.style.setProperty('--load', String((i * 5 + 3) % 8));
    // where it lifts out to when it's chosen: a little outward, along its middle
    s.style.setProperty('--px', `${(Math.sin(i * step) * 9).toFixed(1)}px`);
    s.style.setProperty('--py', `${(-Math.cos(i * step) * 9).toFixed(1)}px`);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', sectorPath(a0, a1));
    const [tx, ty] = polar(i * step, (R + r) / 2 + 6);
    const label = document.createElementNS(NS, 'text');
    label.setAttribute('x', tx);
    const words = display(to).split(' ');
    const lines = words.length > 1 && display(to).length > 8
      ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')]
      : [display(to)];
    label.setAttribute('y', ty - (lines.length > 1 ? 14 : 5));
    lines.forEach((line, j) => {
      const span = document.createElementNS(NS, 'tspan');
      span.setAttribute('x', tx);
      if (j) span.setAttribute('dy', '18');
      span.textContent = line;
      label.append(span);
    });
    const sub = document.createElementNS(NS, 'text');
    sub.setAttribute('class', 'sub'); sub.setAttribute('x', tx); sub.setAttribute('y', ty + (lines.length > 1 ? 25 : 18));
    sub.textContent = subtext(to);
    s.append(p, label, sub);
    g.append(s);
  });
}

function setCore(main, hint, hint2 = '', cls = '') {
  $('count').textContent = main;
  $('hint').textContent = hint;
  $('hint2').textContent = hint2;
  core.setAttribute('class', `core ${cls}`.trim());
}

function showHot(i) {
  if (i === hot) return;
  const was = hot;
  hot = i;
  [...$('sectors').children].forEach((s, k) => s.classList.toggle('hot', k === i));
  if (state !== 'choosing') return;
  if (i < 0) setCore(`${t.files(count)} ${kindLabel}`, t.cancel, t.cancel2, 'cancel');
  else {
    const chosen = display(targets[i]);
    setCore(`${t.files(count)} ${kindLabel}`, t.go, chosen.length > 15 ? `${chosen.slice(0, 14)}…` : chosen, 'go');
    if (!still && was !== -2) sound('tick');
  }
}

// which slice the pointer is over (-1: the middle, or outside the wheel)
function sectorAt(px, py) {
  const box = $('wheel').getBoundingClientRect();
  const k = 440 / (box.width || 440);
  const x = (px - box.left) * k, y = (py - box.top) * k;
  const dx = x - C, dy = y - C;
  const d = Math.hypot(dx, dy);
  if (d < r || d > R + 24 || !targets.length) return -1;
  const step = (Math.PI * 2) / targets.length;
  const a = (Math.atan2(dx, -dy) + Math.PI * 2 + step / 2) % (Math.PI * 2);
  return Math.floor(a / step);
}

// now and then, while it's up, it glitches the way she does (never while you watch it work)
function bugs() {
  clearTimeout(bugTimer);
  if (still || document.documentElement.dataset.theme === 'capri') return;
  bugTimer = setTimeout(() => {
    if (state === 'choosing' || state === 'waiting') {
      disc.classList.remove('bug'); void disc.offsetWidth; disc.classList.add('bug');
      $('monitor-state').textContent = Math.random() > .5 ? 'FRAME DESYNC' : 'SIGNAL DROP';
      setTimeout(() => disc.classList.remove('bug'), 170);
      setTimeout(() => { $('monitor-state').textContent = 'SIGNAL LOCKED'; }, 420);
    }
    if (state !== 'off') bugs();
  }, 3600 + Math.random() * 3200);
}

function sweeps() {
  clearTimeout(sweepTimer);
  if (still || state === 'off' || document.documentElement.dataset.theme === 'capri') return;
  sweepTimer = setTimeout(() => {
    if (state === 'choosing' || state === 'waiting') {
      disc.classList.remove('sweep'); void disc.offsetWidth; disc.classList.add('sweep');
      setTimeout(() => disc.classList.remove('sweep'), 760);
    }
    if (state !== 'off') sweeps();
  }, 1900 + Math.random() * 2400);
}

function close(after = 0) {
  clearTimeout(waitTimer);
  clearTimeout(bugTimer);
  clearTimeout(sweepTimer);
  const current = opening;
  setTimeout(() => {
    if (state === 'working' || state === 'validating' || current !== opening) return;
    state = 'off';
    stage.classList.remove('on');
    disc.classList.remove('up', 'bug');
    stage.classList.add('off');
    setTimeout(() => { if (current === opening) { W.hide(); stage.classList.remove('off'); } }, 280);
  }, after);
}

const extLabel = (mimes) => {
  const sub = String(mimes[0] || '').split('/')[1] || '';
  return (sub.replace(/^x-|^vnd\..*(word|sheet|presentation).*$/, '$1').replace('jpeg', 'jpg').replace('quicktime', 'mov').replace('plain', 'txt').replace('mpeg', 'mp3').toUpperCase().slice(0, 6)) || '?';
};

async function begin(e) {
  const items = [...(e.dataTransfer?.items || [])].filter((it) => it.kind === 'file');
  const files = [...(e.dataTransfer?.files || [])];
  if (!items.length && !files.length) return; // Explorer can populate files only on a later dragover
  state = 'choosing';
  count = Math.max(items.length, files.length);
  const mimes = items.length ? items.map((it) => it.type) : files.map((f) => f.type);
  let discovered = (items.length ? items.map((it) => it.getAsFile()) : files).map((file) => { try { return W.pathOf(file); } catch { return ''; } });
  if (discovered.some((p) => !p) && files.length === count) discovered = files.map((file) => W.pathOf(file));
  const folders = items.some((it) => { try { return Boolean(it.webkitGetAsEntry?.()?.isDirectory); } catch { return false; } });
  const query = { mimes, folders, ...(discovered.every(Boolean) ? { paths: discovered } : {}), requestId: ++requestId };
  const res = await W.targets(query).catch(() => ({ kind: null, targets: [] }));
  kind = res.kind;
  formats = res.targets || [];
  actions = res.actions || [];
  kindLabel = extLabel(mimes);
  $('kind-tag').textContent = kindLabel === '?' ? (kind || 'FILE').toUpperCase() : kindLabel;
  refreshSide();
  stage.classList.remove('off');
  stage.classList.add('on');
  if (!still) sound('bolt');
  bugs();
  sweeps();
  if (!targets.length) {
    const mixed = new Set(mimes.map((m) => m.split('/')[0])).size > 1;
    setCore(mixed ? t.mixed : t.unknown, mixed ? t.mixed2 : t.unknown2, '', 'cancel');
    return;
  }
  showHot(-1);
}

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  if (state === 'waiting') begin(e);
});
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  if (state === 'waiting') begin(e);
  if (state === 'choosing') showHot(sectorAt(e.clientX, e.clientY));
});
document.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null && state === 'choosing') showHot(-1); // left the wheel's window
});
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  const i = state === 'choosing' ? sectorAt(e.clientX, e.clientY) : -1;
  if (i < 0) { close(); return; }
  const paths = [...new Set([...(e.dataTransfer?.files || []), ...(e.dataTransfer?.items || [])].map((f) => {
    try { return W.pathOf(f.kind === 'file' ? f.getAsFile() : f); } catch { return ''; }
  }).filter(Boolean))];
  if (!paths.length) { close(); return; }
  const to = targets[i];
  state = 'validating'; // mouse-up may arrive while Filee checks a folder or uncommon format
  setCore('…', t === T.ru ? 'Проверяю файлы' : 'Checking files', '', 'working');
  const check = await W.targets({ paths, full: true }).catch(() => null);
  const valid = side ? check?.actions?.some((a) => a.id === to.id) : check?.targets?.includes(to);
  if (!valid) { state = 'done'; setCore(t.fail, '', '', 'failed'); close(1600); return; }
  state = 'working';
  clearTimeout(bugTimer);
  clearTimeout(sweepTimer);
  core.classList.add('working');
  setCore('0%', `→ ${display(to)}`, '', 'working');
  const res = await W.run(side ? { paths, action: to.id } : { paths, to }).catch((err) => ({ ok: false, errors: [{ error: String(err?.message || err) }] }));
  state = 'done';
  if (res.ok) {
    $('progress').style.strokeDashoffset = '0';
    setCore('', '', '', 'done');
    if (!still) sound('bolt');
    close(1100);
  } else {
    setCore(t.fail, String(res.errors?.[0]?.error || res.error || '').slice(0, 30), '', 'failed');
    disc.classList.add('bug'); setTimeout(() => disc.classList.remove('bug'), 170);
    close(2600);
  }
});

W.onProgress(({ pct = 0 } = {}) => {
  if (state !== 'working') return;
  $('progress').style.strokeDashoffset = String(415 * (1 - Math.max(0, Math.min(1, pct))));
  $('count').textContent = `${Math.round(pct * 100)}%`;
});

W.onOpen(({ lang = 'ru', motion = 'auto', volume = 0.6, theme } = {}) => {
  applyTheme(theme);
  opening++;
  t = T[lang] || T.en;
  still = motion === 'reduced';
  document.documentElement.dataset.motion = still ? 'reduced' : 'full';
  try { voice.configure({ volume: Math.max(0, Math.min(1.5, Number(volume) || 0)) }); } catch { /* fine */ }
  state = 'waiting';
  side = 0;
  page = 0;
  requestId++;
  formats = [];
  actions = [];
  targets = [];
  hot = -2;
  $('sectors').replaceChildren();
  $('progress').style.strokeDashoffset = '415';
  setCore('…', '');
  refreshSide();
  stage.classList.remove('on', 'off');
  disc.classList.remove('bug', 'up');
  disc.classList.remove('sweep');
  $('monitor-state').textContent = 'SIGNAL LOCKED';
  $('kind-tag').textContent = 'READY';
  // Draw the dial before Explorer delivers dragenter; file formats fill in on arrival.
  stage.classList.add('on');
  // no files dragged in a moment (a text, a window, nothing): it goes without ever showing
  clearTimeout(waitTimer);
  waitTimer = setTimeout(() => { if (state === 'waiting') close(); }, 2500);
});
// the button let go somewhere else (no drop here): it folds away
W.onUp(() => { if (state === 'waiting' || state === 'choosing') close(80); });
W.onFlip(flipSide);
W.onPage(() => turnPage(1));
W.onExpanded((data) => {
  if (data.requestId !== requestId || state !== 'choosing') return;
  formats = data.targets;
  if (!side) refreshSide();
});
W.onPreview(() => {
  state = 'choosing'; count = 2; kind = 'image'; kindLabel = 'PNG'; side = 1; page = 0;
  formats = ['jpg', 'webp', 'pdf', 'avif', 'svg', 'ico', 'tiff', 'bmp'];
  actions = [
    { label: 'ПОВЕРНУТЬ ↶', sub: '90°' }, { label: 'УБРАТЬ ФОН', sub: 'PNG' },
    { label: 'ОБРЕЗАТЬ', sub: 'ВЫБОР ОБЛАСТИ' }, { label: 'СЖАТЬ ИЗОБРАЖЕНИЕ', sub: 'PNG/JPG' },
    { label: 'УМЕНЬШИТЬ', sub: '50%' }, { label: 'ОБЪЕДИНИТЬ', sub: 'IMAGE' },
    { label: 'Ч/Б', sub: 'IMAGE' }, { label: 'ВЕКТОР SVG', sub: 'SVG' },
  ];
  $('kind-tag').textContent = 'PNG'; refreshSide(); hot = -2; showHot(1);
});
let lastWheelFlip = 0;
document.addEventListener('wheel', (e) => {
  if (Date.now() - lastWheelFlip < 320) return;
  lastWheelFlip = Date.now();
  turnPage(e.deltaY);
}, { passive: true });
