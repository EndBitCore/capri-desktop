import {windowArrival, sharpExit, configureWindowEffects} from './window-effects.mjs';
import { setMotion } from './cpfx.js';
import { applyTheme } from './themes.mjs';
import { Voice } from './voice.js';

const host = window.wheel;
const stage = document.getElementById('stage');
const disc = document.getElementById('disc');
const sectors = document.getElementById('sectors');
const defs = document.getElementById('petals-defs');
const modeButton = document.getElementById('wheel-mode');
const core = document.getElementById('core');
const coreOutlines = core.querySelectorAll('.w-core-poly, .progress');
const count = document.getElementById('count');
const hint = document.getElementById('hint');
const status = document.getElementById('status');
const voice = new Voice();
const NS = 'http://www.w3.org/2000/svg';
const C = 240;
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
let exiting = false;
let cancelExit = null;
let cancelFanExit = null;
let idleHint = '';
let hot = null;
let russian = true;
let still = false;
let fileMode = false;
let converting = false;

const fan = document.getElementById('fan');
let cx, cy, layoutScale = 1;
let pinned = null;

function position(origin) {
  // Fit the complete design on screen before opening so hovering does not move its center.
  layoutScale = Math.min(1, (innerWidth - 24) / 900, (innerHeight - 24) / 540);
  const half = 220 * layoutScale;
  cx = Math.max(half + 12, Math.min(innerWidth - 672 * layoutScale - 12, origin.x));
  cy = Math.max(half + 12, Math.min(innerHeight - 290 * layoutScale - 12, origin.y));
  document.documentElement.style.setProperty('--layout-scale', layoutScale);
  stage.style.left = `${cx}px`;
  stage.style.top = `${cy}px`;
}

function fitHint() {
  hint.removeAttribute('textLength');
  hint.removeAttribute('lengthAdjust');
  if (hint.getComputedTextLength() > 116) {
    hint.setAttribute('textLength', '116');
    hint.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }
}

function svgElement(name, attrs = {}) {
  const element = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  return element;
}

function petalPoints(angle, points) {
  return points.map(([x, y]) => [
    C + x * Math.cos(angle) - y * Math.sin(angle),
    C + x * Math.sin(angle) + y * Math.cos(angle),
  ].map(n => n.toFixed(1)).join(','));
}

function draw() {
  showFan(null);
  sectors.replaceChildren();
  defs.replaceChildren();
  hot = null;
  const step = Math.PI * 2 / targets.length;
  const hub = targets.map((_, index) => {
    const angle = -Math.PI / 2 + step * index;
    return [C + 76 * Math.cos(angle), C + 76 * Math.sin(angle)].join(',');
  }).join(' ');
  for (const outline of coreOutlines) outline.setAttribute('points', hub);

  targets.forEach((action, index) => {
    const angle = -Math.PI / 2 + step * (index + .5);
    const rotation = angle * 180 / Math.PI;
    const hasMenu = !fileMode && ['translator', 'snip'].includes(action.id);
    const group = svgElement('g', {
      class: `sector${action.id === 'translator' ? ' accent-pink' : ''}${action.enabled ? ' enabled' : ''}`,
      'data-id': action.id, 'data-label': action.label, role: 'button',
      'aria-label': [action.label, action.sub].filter(Boolean).join(' '),
      ...(hasMenu ? { 'aria-haspopup': 'true' } : {}),
    });
    group.style.setProperty('--px', `${Math.cos(angle) * 5}px`);
    group.style.setProperty('--py', `${Math.sin(angle) * 5}px`);

    const points = petalPoints(angle, [[72,-33],[163,-86],[204,0],[163,86],[72,33]]);
    const path = `M${points.join(' L')} Z`;
    const clipId = `wheel-petal-${index}`;
    const clip = svgElement('clipPath', { id: clipId });
    clip.append(svgElement('path', { d: path }));
    defs.append(clip);
    group.append(svgElement('path', { class: 'petal-shape', d: path }));

    const sweep = svgElement('g', { 'clip-path': `url(#${clipId})` });
    const radial = svgElement('g', { transform: `rotate(${rotation} ${C} ${C})` });
    radial.append(svgElement('rect', { class: 'radial-fill', x: 310, y: 144, width: 142, height: 192 }));
    sweep.append(radial);
    group.append(sweep, svgElement('path', { class: 'petal-outline', d: path }));
    group.append(svgElement('polygon', {
      class: 'petal-strip', points: petalPoints(angle, [[72,-24],[77,-26],[77,26],[72,24]]).join(' '),
    }));

    const tx = C + Math.cos(angle) * 140;
    const ty = C + Math.sin(angle) * 140;
    const label = svgElement('text', { class: 'petal-title', x: tx, y: ty - 3 });
    if (action.label.length > 9) label.style.fontSize = '13px';
    label.textContent = action.label;
    const sub = svgElement('text', { class: 'petal-sub', x: tx, y: ty + 15 });
    sub.textContent = action.id === 'translator' ? 'ИИ · ТЕКСТ' : action.sub;
    if (action.id === 'auto-layout') {
      label.style.fontSize = '10px';
      label.setAttribute('y', ty - 12);
      sub.setAttribute('y', ty + 2);
      const status = svgElement('text', { class: 'petal-sub', x: tx, y: ty + 17 });
      status.textContent = action.enabled ? 'ВКЛ' : 'ВЫКЛ';
      group.setAttribute('aria-pressed', String(action.enabled));
      group.append(status);
    }
    group.append(label, sub);
    sectors.append(group);
  });
  fitHint();
  document.fonts.ready.then(fitHint);
}

function sound(cue, options) {
  try { voice.play(cue, options); } catch { /* Audio may be unavailable. */ }
}

function refreshMode() {
  targets = fileMode ? formats.map(format => ({ ...format, sub: russian ? format.ru : format.en })) : actions;
  modeButton.textContent = fileMode
    ? (russian ? 'ДЕЙСТВИЯ ⇄ ФАЙЛЫ' : 'ACTIONS ⇄ FILES')
    : (russian ? 'ФАЙЛЫ ⇄ ДЕЙСТВИЯ' : 'FILES ⇄ ACTIONS');
  modeButton.title = fileMode ? (russian ? 'Показать действия' : 'Show actions') : (russian ? 'Показать форматы файлов' : 'Show file formats');
  modeButton.setAttribute('aria-pressed', String(fileMode));
  count.textContent = fileMode ? (russian ? 'ФАЙЛЫ' : 'FILES') : 'CAPRI';
  idleHint = fileMode ? (russian ? 'ФОРМАТ' : 'FORMAT') : (russian ? 'БЫСТРЫЙ ПУСК' : 'QUICK LAUNCH');
  hint.textContent = idleHint;
  status.textContent = '';
  draw();
}

function toggleMode() {
  if (converting || exiting || !stage.classList.contains('on')) return;
  fileMode = !fileMode;
  refreshMode();
  if (!still) {
    disc.classList.remove('turn');
    void disc.offsetWidth;
    disc.classList.add('turn');
  }
  sound('bolt', { soft: true });
}

function exitWheel(done) {
  if (converting || exiting || !stage.classList.contains('on')) return;
  exiting = true;
  stage.classList.add('exiting');
  if (!fan.hidden) cancelFanExit = sharpExit(fan, () => {}, { sound: false });
  cancelExit = sharpExit(stage, () => {
    showFan(null);
    stage.classList.remove('on', 'exiting');
    exiting = false;
    done();
  });
}

function close() { exitWheel(() => host.hide()); }

host.onOpen(({ ticket, actions: next, origin, lang, theme, motion, volume = 0.6 }) => {
  cancelExit?.();
  cancelFanExit?.();
  exiting = false;
  stage.classList.remove('exiting', 'cp-pre');
  fan.classList.remove('cp-pre');
  position(origin);
  actions = next;
  fileMode = false;
  russian = lang === 'ru';
  applyTheme(theme);
  still = motion === 'reduced' || (motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  setMotion(motion);
  configureWindowEffects({ volume });
  document.documentElement.lang = lang;
  voice.configure({ muted: volume <= 0, volume });
  disc.classList.remove('turn');
  stage.classList.remove('off'); stage.classList.add('on');
  refreshMode();
  windowArrival(stage, { sound: false, reduced: () => still });
  host.shown(ticket);
});
host.onClose(close);

disc.addEventListener('animationend', ({ animationName }) => {
  if (animationName === 'wheel-turn') disc.classList.remove('turn');
});

function highlight(sector) {
  if (converting || exiting || hot === sector) return;
  hot?.classList.remove('hot');
  pinned = null;
  hot = sector;
  showFan(hot?.dataset.id);
  hot?.classList.add('hot');
  hint.textContent = hot?.dataset.label || idleHint;
  fitHint();
  if (hot) sound('tick');
}

async function select(id) {
  if (converting || exiting || !stage.classList.contains('on')) return;
  sound('blip');
  if (!fileMode) {
    exitWheel(async () => {
      const ran = await host.run(id).catch(() => false);
      if (!ran) {
        stage.classList.add('on');
        stage.classList.remove('cp-pre');
        sound('error');
        showFan(hot?.dataset.id);
      }
    });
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

const commandIcons = {
  "text:improve": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7.5 14 12 4.5 16.5 14M9 11h6\"/><path d=\"M4.5 19c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 3-1.6 4.5 0\"/></svg>",
  "text:natural": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M5 19 15 9M8 16c-3-5 1-10 11-11 0 9-3 14-10 12\"/></svg>",
  "text:fix": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"2.5\" y=\"5.5\" width=\"19\" height=\"13\" rx=\"2\"/><path d=\"M6.5 10h1M10.5 10h1M14.5 10h1M17.5 10h.5M7 14.5h10\"/></svg>",
  "text:business": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 5.5h16v11H9l-5 3.5z\"/><path d=\"M8.5 9.5h7M8.5 12.5h5\"/></svg>",
  "text:expand": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 17.5V20h2.5L18.6 7.9l-2.5-2.5L4 17.5Z\"/><path d=\"m14.8 6.7 2.5 2.5M4 4h6M4 8h4\"/></svg>",
  "text:short": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M17 7H7l3-3M7 17h10l-3 3\"/></svg>",
  "translate": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 5h12M9 3v2M5 5c1 6 4 9 9 11M13 5c-1 6-4 9-10 12M14 21l4-10 4 10M16 17h4\"/></svg>",
  "region": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" aria-hidden=\"true\"><path d=\"M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6\"/></svg>",
};

const commands = [
  ['text:improve', 'Улучшить текст', 'Ошибки и ясность', 'A'],
  ['translate', 'Перевести', '', '文'],
  ['text:business', 'По-деловому', 'Официальный тон', '▣'],
  ['text:reply', 'Ответить', 'Ответ по контексту', '↩'],
  ['text:rephrase', 'Перефразировать', 'Смысл в новых словах', '⇄'],
  ['text:natural', 'Естественно', 'Живой язык', '≈'],
  ['text:expand', 'Больше', 'Развернуть текст', '+'],
  ['text:layout', 'Поменять раскладку', 'RU ⇄ EN', '⇄'],
];
const gaze = [
  ['region', 'Выделить область', 'Фрагмент экрана', '⌗'],
  ['snip-translate', 'Перевести область', 'Текст на экране', '文'],
];
const langs = { en:'English', ru:'Русский', de:'Deutsch', fr:'Français', es:'Español', zh:'中文', ja:'日本語' };

function setLanguageMenu(open, explicit = false) {
  clearTimeout(languageHoverTimer);
  clearTimeout(languageCloseTimer);
  languageExplicit = open && explicit;
  const panel = fan.querySelector('.lang-fan');
  if (!panel) return;
  panel.classList.toggle('open', open);
  panel.inert = !open;
  const button = fan.querySelector('[data-key="translate"]');
  button?.classList.toggle('active', open);
  button?.setAttribute('aria-expanded', String(open));
}

function showFan(id) {
  setLanguageMenu(false);
  const rows = id === 'translator' ? commands : id === 'snip' ? gaze : null;
  fan.hidden = !rows;
  if (rows) fan.classList.remove('cp-pre');
  stage.classList.toggle('with-translator', id === 'translator');
  if (!rows) { pinned = null; return; }

  const isGaze = id === 'snip';
  const left = isGaze && cx >= 360 * layoutScale + 12;
  fan.classList.toggle('gaze', isGaze);
  fan.classList.toggle('left', left);
  // The translator always occupies the right side, with the language list to its right.
  const sideX = left ? Math.max(12, cx - 435 * layoutScale) : cx + 194 * layoutScale;
  const sideY = isGaze ? cy + 154 * layoutScale : cy;
  fan.style.left = `${sideX}px`;
  const halfFan = (isGaze ? 85 : 230) * layoutScale + 8;
  fan.style.top = `${Math.max(halfFan, Math.min(innerHeight - halfFan, sideY))}px`;

  const direction = left ? -1 : 1;
  fan.innerHTML = `<div class="sub-fan"><div class="sub-fan-header">${hot.dataset.label} // КОМАНДЫ</div><div class="fan-list">${rows.map(([key,title,desc,icon], index) => {
    const translation = key === 'translate';
    const description = translation ? 'Выбор языка' : desc;
    return `<button type="button" class="sub-blade${translation ? ' has-sub' : ''}" data-key="${key}" ${translation ? 'aria-controls="wheel-languages" aria-expanded="false"' : ''}>
      ${isGaze ? `<span class="blade-right"><span class="blade-arrow">←</span><span class="blade-idx">${String(index + 1).padStart(2, '0')}</span></span><span class="blade-text"><span class="blade-title">${title}</span><span class="blade-desc">${description}</span></span><span class="blade-icon">${commandIcons[key] || icon}</span>` : `<span class="blade-left"><span class="blade-icon">${commandIcons[key] || icon}</span><span class="blade-text"><span class="blade-title">${title}</span><span class="blade-desc">${description}</span></span></span><span class="blade-right"><span class="blade-idx">${String(index + 1).padStart(2, '0')}</span><span class="blade-arrow">${translation ? '▸' : '→'}</span></span>`}
    </button>`;
  }).join('')}</div></div>`;
  fan.querySelectorAll('.sub-blade').forEach((button, index) => {
    button.style.setProperty('--row', index);
    if (isGaze) button.style.setProperty('--arc-x', `${index * 4 * direction}px`);
    else {
      const offset = index / Math.max(1, rows.length - 1) * 2 - 1;
      button.style.setProperty('--command-inset', `${Math.round(-18 * offset ** 2)}px`);
    }
  });
  if (!isGaze) {
    fan.insertAdjacentHTML('beforeend', `<div id="wheel-languages" class="lang-fan" inert><div class="lang-fan-header">НА КАКОЙ ЯЗЫК</div><div class="fan-list">${Object.entries(langs).map(([code,name]) =>
      `<button type="button" class="lang-chip" data-key="text:translate:${code}"><span class="lang-left"><span class="lang-code-box">${code.toUpperCase()}</span><span class="lang-name">${name}</span></span><span class="lang-arrow">→</span></button>`).join('')}</div></div>`);
    const languageButtons = [...fan.querySelectorAll('.lang-chip')];
    languageButtons.forEach((button, index) => {
      const t = index / (languageButtons.length - 1) * 2 - 1;
      button.style.setProperty('--lx', `${Math.round((1 - t * t) * 14 - 10)}px`);
    });
  }
  // Establish the starting transform before opening, so every row actually animates.
  const subFan = fan.querySelector('.sub-fan');
  void subFan.offsetWidth;
  subFan.classList.add('open');
}

let languageHoverTimer = 0, languageCloseTimer = 0, pressedFanKey = null;
let languageExplicit = false;
fan.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch' || event.buttons || languageExplicit) return;
  const row = event.target.closest('[data-key]');
  const panel = event.target.closest('.lang-fan');
  clearTimeout(languageCloseTimer);
  clearTimeout(languageHoverTimer);
  if (panel || row?.dataset.key === 'translate') {
    if (!panel && !fan.querySelector('.lang-fan.open')) {
      languageHoverTimer = setTimeout(() => {
        if (row.isConnected && row.matches(':hover')) setLanguageMenu(true);
      }, 160);
    }
  } else if (fan.querySelector('.lang-fan.open')) {
    languageCloseTimer = setTimeout(() => setLanguageMenu(false), 220);
  }
});
fan.addEventListener('pointerleave', event => {
  if (event.pointerType === 'touch' || languageExplicit) return;
  clearTimeout(languageHoverTimer);
  clearTimeout(languageCloseTimer);
  languageCloseTimer = setTimeout(() => setLanguageMenu(false), 220);
});
fan.addEventListener('pointerdown', event => {
  clearTimeout(languageHoverTimer);
  pressedFanKey = event.target.closest('[data-key]')?.dataset.key || null;
}, true);
fan.addEventListener('pointercancel', () => { pressedFanKey = null; });

function aim(x, y) {
  const angle = Math.atan2(x, -y) + Math.PI * 2;
  const index = Math.floor(angle / (2 * Math.PI) * targets.length) % targets.length;
  highlight(Math.hypot(x, y) < 70 * layoutScale ? null : sectors.children[index]);
}

document.addEventListener('pointermove', event => {
  if (exiting || !stage.classList.contains('on') || fan.contains(event.target) || modeButton.contains(event.target)) return;
  const x = (event.clientX - cx) / layoutScale;
  const y = (event.clientY - cy) / layoutScale;
  if (Math.hypot(x, y) < 70) { aim(0, 0); return; }
  if (pinned) return;
  // Preserve the active petal while the pointer crosses the transparent space into its commands.
  const onPetal = event.target.closest?.('.sector');
  if (!onPetal && !fan.hidden && hot?.dataset.id === 'translator' && x >= 150 && Math.hypot(x, y) >= 180 && x <= 672 && Math.abs(y) <= 250) return;
  if (!fan.hidden && hot?.dataset.id === 'snip' && fan.classList.contains('left') && x < -85 && x > -460 && y >= 45 && y <= 225) return;
  aim(event.clientX - cx, event.clientY - cy);
});
modeButton.addEventListener('click', toggleMode);
function activate(id, keyboard = true) {
  if (exiting) return;
  if (id === 'translator' || id === 'snip') {
    highlight([...sectors.children].find(el => el.dataset.id === id));
    pinned = id;
    if (keyboard) fan.querySelector('button')?.focus();
  } else if (id === 'translate') {
    const open = !languageExplicit;
    setLanguageMenu(open, true);
    if (open && keyboard) fan.querySelector('.lang-chip')?.focus();
  } else if (id) {
    if (id.startsWith('text:translate:') && !fan.querySelector('.lang-fan.open')) return;
    select(id === 'region' ? 'snip' : id);
  }
}
document.addEventListener('click', event => {
  if (exiting || event.button || modeButton.contains(event.target)) return;
  if (core.contains(event.target)) { close(); return; }
  if (fan.contains(event.target)) {
    const key = event.target.closest('button')?.dataset.key;
    const pressed = pressedFanKey;
    pressedFanKey = null;
    if (event.detail && key !== pressed) return;
    return activate(key, event.detail === 0);
  }
  if (event.isTrusted) {
    if (!event.target.closest('.sector') && Math.hypot(event.clientX-cx,event.clientY-cy)>220*layoutScale) {
      close();
      return;
    }
    aim(event.clientX - cx, event.clientY - cy);
    if (!hot) { close(); return; }
  }
  activate(event.target.closest('.sector')?.dataset.id || hot?.dataset.id);
});
document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') {
    if (fan.querySelector('.lang-fan.open') && !fan.hidden) {
      setLanguageMenu(false);
      fan.querySelector('[data-key="translate"]')?.focus();
    } else close();
    return;
  }
  if(e.key==='Tab'){ return; }
  if(/^[1-6]$/.test(e.key)) activate(targets[+e.key-1]?.id);
  if(!fan.hidden && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)){
    e.preventDefault();
    const panel = document.activeElement.closest('.lang-fan.open') || fan.querySelector('.sub-fan');
    const buttons = [...panel.querySelectorAll('button')];
    const current = buttons.indexOf(document.activeElement);
    const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1
      : current < 0 ? (e.key === 'ArrowUp' ? buttons.length - 1 : 0)
        : (current + step + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  }
});
let previous = false, stickActive = false, navHeld = false;
let padFrame = 0;
function schedulePadPoll() {
  if (!padFrame && stage.classList.contains('on') && navigator.getGamepads?.().some(Boolean)) {
    padFrame = requestAnimationFrame(pollPad);
  }
}
function pollPad(){
  padFrame = 0;
  if(!stage.classList.contains('on')) return;
  const pad=navigator.getGamepads?.().find(Boolean);
  if(pad){
    const [x,y]=pad.axes;
    const moving = Math.hypot(x,y)>.35;
    if (fan.contains(document.activeElement)) {
      const direction = pad.buttons[12]?.pressed ? -1 : pad.buttons[13]?.pressed ? 1 : 0;
      if (direction && !navHeld) document.dispatchEvent(new KeyboardEvent('keydown',{key:direction>0?'ArrowDown':'ArrowUp'}));
      navHeld = Boolean(direction);
    } else if (moving || stickActive) aim(moving?x*150*layoutScale:0,moving?y*150*layoutScale:0);
    stickActive = moving;
    if(pad.buttons[0]?.pressed&&!previous) activate(document.activeElement.dataset.key||hot?.dataset.id);
    previous=pad.buttons[0]?.pressed;
    if(pad.buttons[1]?.pressed)close();
  }
  if (pad) padFrame = requestAnimationFrame(pollPad);
}
host.onOpen(schedulePadPoll);
window.addEventListener('gamepadconnected', schedulePadPoll);
