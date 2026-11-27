// Her text panel (main/textfix.js, Ctrl+Alt+E): what you selected, her version of it as it comes (what she changed lit
// up), the other things she can do with it, and Paste — her version in place of your selection.

import * as cp from './cpfx.js';
import { applyTheme } from './themes.mjs';

const tf = window.tf;
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };

const T = {
  ru: {
    title: 'ТЕКСТ', reading: 'Копирую выделенное…', nothing: 'Сначала выдели текст, чумба, потом Ctrl+Alt+E.', paste: 'Вставить вместо выделенного', copy: 'Копировать',
    modes: { fix: 'Исправить ошибки', layout: 'Раскладка', better: 'Понятнее', short: 'Короче', polite: 'Вежливее', translate: 'Перевести' },
    working: { fix: 'Ищу опечатки…', layout: 'Меняю раскладку…', better: 'Переписываю…', short: 'Режу лишнее…', polite: 'Делаю помягче…', translate: 'Перевожу…' },
    done: { fix: 'Готово. Подсвечено, что поменяла.', same: 'Ошибок не нашла — чисто.', other: 'Готово.' },
    nobrain: 'Мой мозг сейчас не отвечает — запусти его в Mainframe.', err: 'Не вышло: ',
  },
  en: {
    title: 'TEXT', reading: 'Copying the selection…', nothing: 'Select some text first, choom, then Ctrl+Alt+E.', paste: 'Paste over the selection', copy: 'Copy',
    modes: { fix: 'Fix mistakes', layout: 'Layout', better: 'Clearer', short: 'Shorter', polite: 'Politer', translate: 'Translate' },
    working: { fix: 'Hunting typos…', layout: 'Switching the layout…', better: 'Rewriting…', short: 'Cutting it down…', polite: 'Softening it…', translate: 'Translating…' },
    done: { fix: 'Done. What I changed is lit up.', same: 'No mistakes — it’s clean.', other: 'Done.' },
    nobrain: 'My brain isn’t answering — start it in the Mainframe.', err: 'Didn’t work: ',
  },
};
let t = T.ru;
let original = '';
let mode = 'fix';

// her version with the words she changed lit up (a word-level longest common run against yours)
function marked(a, b) {
  const A = a.split(/(\s+)/);
  const B = b.split(/(\s+)/);
  if (A.length * B.length > 2.5e6) return [b];
  const n = A.length;
  const m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (j < m) {
    if (i < n && A[i] === B[j]) { out.push(B[j]); i++; j++; } else if (i < n && L[i + 1][j] >= L[i][j + 1]) i++;
    else { out.push(/^\s+$/.test(B[j]) ? B[j] : el('mark', { textContent: B[j], style: `--k:${Math.min(out.length, 40)}` })); j++; }
  }
  return out;
}

function state(text, live = false) {
  $('state').textContent = text;
  $('state').classList.toggle('live', live);
}
function out(nodes, cls = '') {
  $('out').className = `out${cls ? ` ${cls}` : ''}`;
  $('out').replaceChildren(...(Array.isArray(nodes) ? nodes : [nodes]));
}
function modes() {
  $('modes').replaceChildren(...Object.entries(t.modes).map(([k, label]) => el('button', { type: 'button', className: k === mode ? 'on' : '', textContent: label, onclick: () => { if (original) tf.mode(k); } })));
}
const ready = (on) => { $('paste').disabled = !on; $('copy').disabled = !on; };

async function start() {
  const [lang, theme] = await Promise.all([tf.lang().catch(() => 'ru'), tf.theme?.().catch(() => undefined)]);
  applyTheme(theme);
  tf.onTheme?.((nextTheme) => applyTheme(nextTheme));
  t = T[lang] || T.en;
  document.documentElement.lang = lang;
  $('title').textContent = t.title;
  $('paste').textContent = t.paste;
  $('copy').textContent = t.copy;
  modes();
  $('x').onclick = () => tf.close();
  $('copy').onclick = () => { tf.copy(); $('copy').textContent = '✓'; setTimeout(() => { $('copy').textContent = t.copy; }, 1000); };
  $('paste').onclick = () => { ready(false); tf.paste(); };
  // her Mainframe's look and sounds: it snaps open and shut, the rows rise in, the screen tears now and then
  const box = $('box');
  cp.install(box);
  tf.onOpen?.(({ motion, theme: openTheme } = {}) => {
    if (openTheme) applyTheme(openTheme);
    cp.setMotion(motion || 'auto');
    cp.boot(box);
    if (document.documentElement.dataset.theme !== 'capri') {
      setTimeout(() => cp.decode($('title'), { dur: 360 }), 120);
    }
  });
  tf.onShut?.(() => cp.shut(() => {}));
  // (v95) Ctrl+C: what you selected in it, or her whole version; Enter pastes, Esc closes. A click gives it the keyboard.
  document.addEventListener('mousedown', () => tf.keys?.());
  const flash = () => { $('copy').textContent = '✓'; setTimeout(() => { $('copy').textContent = t.copy; }, 1000); };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { tf.close(); return; }
    if (e.key === 'Enter' && !$('paste').disabled) { ready(false); tf.paste(); return; }
    if (!(e.ctrlKey || e.metaKey) || (e.code !== 'KeyC' && e.code !== 'Insert')) return;
    e.preventDefault();
    const sel = String(window.getSelection?.() || '').trim();
    if (sel) { tf.copyText?.(sel); flash(); } else if (!$('copy').disabled) { tf.copy(); flash(); }
  });
  document.addEventListener('contextmenu', (e) => {
    const sel = String(window.getSelection?.() || '').trim();
    e.preventDefault();
    if (sel) { tf.copyText?.(sel); flash(); }
  });
  tf.onReading(() => { original = ''; ready(false); $('orig').textContent = ''; out('', 'quiet'); state(t.reading, true); });
  tf.onNothing(() => { state(''); out(t.nothing, 'quiet'); cp.sfx.deny(); cp.burst(0.6); });
  tf.onText(({ text }) => { original = text; $('orig').textContent = text; });
  tf.onStart(({ mode: m }) => {
    if (m !== mode && original) { cp.sfx.tab(); cp.burst(0.7); }
    mode = m; modes(); ready(false); out('', ''); state(t.working[m], true);
  });
  tf.onDelta(({ text }) => out(text));
  tf.onDone(({ text }) => {
    const same = text.trim() === original.trim();
    out(mode === 'fix' || mode === 'better' || mode === 'short' || mode === 'polite' ? marked(original, text) : text);
    state(mode === 'fix' ? (same ? t.done.same : t.done.fix) : t.done.other);
    ready(true); // always: "no mistakes" still lets you put it back (it was greyed out and looked broken)
    // her version lands: a flash along the box, the changes light up one after another, a crackle
    const o = $('out');
    o.classList.remove('landed');
    void o.offsetWidth;
    if (!cp.calm()) { o.classList.add('landed'); cp.burst(0.5); } else cp.sfx.select();
  });
  tf.onError(({ error }) => { state(''); out(error === 'nobrain' ? t.nobrain : t.err + error, 'err'); cp.sfx.deny(); cp.burst(1); });
}

start();
