import { tr, localizePage } from './tool-ui-i18n.mjs';
localizePage();
import { switchLayout } from './textfix-local.mjs';
import { configureWindowEffects } from './window-effects.mjs';
import { translatorArrival, translatorExit } from './textfix-window.mjs';
import { setMotion, calm } from './cpfx.js';

const $ = id => document.getElementById(id);
const bridge = window.tf;
const source = $('src-input');
const output = $('dst-output');
const labels = { fix: tr('Исправить'), layout: tr('Автоматическая раскладка'), formal: tr('Деловой'), better: tr('Больше'), short: tr('Кратко'), translate: tr('Перевод') };
const names = { ru: 'Русский', en: 'English', ja: '日本語', de: 'Deutsch', fr: 'Français', es: 'Español', zh: '中文', ko: '한국어' };
const local = { layout: switchLayout };
const state = { from: 'ru', to: 'en', tone: 'fix', history: [] };
const cache = new Map();
let timer;
let version = 0;
let controller;
let ready = false;
let result = '';
let cancelWindowEffect;
let operationVersion = 0;

function toast(text) {
  $('capri-toast').textContent = text;
  $('capri-toast').classList.add('is-visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('capri-toast').classList.remove('is-visible'), 1900);
}

function updateSlider() {
  const active = $('tone-bar').querySelector('.is-active');
  $('tone-slider').hidden = !active;
  if (!active) return;
  $('tone-slider').style.width = active.offsetWidth + 'px';
  $('tone-slider').style.transform = `translateX(${active.offsetLeft - 4}px)`;
}

function sync() {
  for (const button of document.querySelectorAll('.tone-btn')) {
    const active = button.dataset.tone === state.tone;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  }
  for (const [side, language] of [['src', state.from], ['dst', state.to]]) {
    for (const button of document.querySelectorAll(`#${side}-langs [data-lang]`)) {
      button.classList.toggle(button.classList.contains('lang-chip') ? 'is-active' : 'is-selected', button.dataset.lang === language);
    }
    const extra = !['ru', 'en'].includes(language);
    $(side + '-more-btn').classList.toggle('is-active', extra);
    $(side + '-more-lbl').textContent = extra ? names[language] || language.toUpperCase() : tr('Ещё');
  }
  $('tone-badge').textContent = labels[state.tone];
  $('char-count').textContent = `${source.value.length.toLocaleString('ru')} / 12 000`;
  $('src-pane-label').textContent = tr('Исходный текст · ') + state.from.toUpperCase();
  $('dst-pane-label').textContent = state.tone !== 'translate'
    ? labels[state.tone] + (local[state.tone]?tr(' · Локально'):tr(' · ИИ')) : tr('Перевод · ') + state.to.toUpperCase();
  document.querySelector('.capri-crown__badge span').textContent = local[state.tone] ? tr('Локально · 0 токенов') : tr('Обработка · ИИ');
  $('copy-btn').disabled = $('save-hist-btn').disabled = $('paste-btn').disabled = !ready;
  $('insert-btn').disabled = source.disabled;
  $('translate-btn').disabled = !source.value.trim();
  updateSlider();
}

function cancel({ remote = true } = {}) {
  clearTimeout(timer);
  controller?.abort();
  controller = null;
  if (remote) bridge?.cancelDraft();
  version++;
}

let resultAnimation = null;
function show(text, { success = false, sound = false } = {}) {
  const wasBusy = $('dst-pane').getAttribute('aria-busy') === 'true';
  resultAnimation?.cancel();
  resultAnimation = null;
  ready = success;
  result = success ? text : '';
  output.textContent = text;
  output.classList.toggle('is-empty', !success);
  output.classList.remove('is-updating');
  $('dst-pane').setAttribute('aria-busy', 'false');
  if (success) {
    $('dst-pane').classList.remove('is-translating');
    void $('dst-pane').offsetWidth;
    $('dst-pane').classList.add('is-translating');
    if (!calm() && (sound || wasBusy)) {
      resultAnimation = output.animate([{ opacity: .35, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    if (sound) audio.translate();
  }
  sync();
}

const errors = {
  nobrain: tr('Выбери и запусти модель в Mainframe.'),
  'same-language': tr('Выбери разные языки.'),
  'language-drift': tr('Модель ответила на другом языке. Повтори перевод.'),
  'empty-result': tr('Модель вернула пустой результат.'),
  'draft-too-long': tr('Сократи текст до 12 000 символов.'),
};

function processText({ sound = false, restored } = {}) {
  cancel();
  sync();
  if (restored !== undefined) return show(restored, { success: true });
  const text = source.value;
  if (!text.trim()) return show(tr('Введите текст…'));
  if (local[state.tone]) return show(local[state.tone](text), { success: true, sound });
  if (text.length > 12000) return show(errors['draft-too-long']);
  if (state.tone==='translate' && state.from === state.to) return show(errors['same-language']);
  const { from, to, tone } = state;
  // Full text keys avoid hash collisions between cached translations.
  const key = JSON.stringify([from, to, tone, text]);
  if (cache.has(key)) return show(cache.get(key), { success: true, sound });
  show(state.tone==='translate'?tr('Перевожу…'):tr('Редактирую…'));
  output.classList.add('is-updating');
  $('dst-pane').setAttribute('aria-busy', 'true');
  const current = version;
  controller = new AbortController();
  const signal = controller.signal;
  timer = setTimeout(async () => {
    try {
      let translated;
      if (bridge) {
        const reply = await bridge.editDraft(tone==='fix'?'proofread':tone, text, { from, to, tone });
        if (reply.error) throw new Error(reply.error);
        translated = reply.text;
      } else {
        // The host supplies its API adapter. Credentials belong on its server.
        if (typeof window.capriTranslate !== 'function') throw new Error(tr('Подключите window.capriTranslate({ text, from, to, tone, signal }) для перевода.'));
        translated = await window.capriTranslate({ text, from, to, tone, signal });
      }
      if (signal.aborted || current !== version) return;
      if (typeof translated !== 'string' || !translated.trim()) throw new Error('empty-result');
      if (cache.size >= 40) cache.delete(cache.keys().next().value);
      cache.set(key, translated);
      show(translated, { success: true, sound });
    } catch (error) {
      if (signal.aborted || current !== version) return;
      show(errors[error.message] || error.message);
    }
  }, 400);
}

function closeMenus({ focus = false } = {}) {
  for (const wrap of document.querySelectorAll('.lang-more-wrap')) {
    if (focus && wrap.classList.contains('is-open')) wrap.querySelector('button').focus();
    wrap.classList.remove('is-open');
    wrap.querySelector('button').setAttribute('aria-expanded', 'false');
    wrap.querySelector('.lang-more-menu').inert = true;
  }
}
for (const button of document.querySelectorAll('.tone-btn')) {
  button.onclick = () => { state.tone = button.dataset.tone; closeMenus(); processText({ sound: true }); };
}
for (const side of ['src', 'dst']) {
  const menu = $(side + '-more-menu');
  const trigger = $(side + '-more-btn');
  trigger.setAttribute('aria-controls', menu.id);
  trigger.setAttribute('aria-haspopup', 'menu');
  menu.inert = true;
  trigger.onclick = event => {
    event.stopPropagation();
    const open = !$(side + '-more-wrap').classList.contains('is-open');
    closeMenus();
    if (open) {
      $(side + '-more-wrap').classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      menu.inert = false;
    }
  };
  trigger.onkeydown = event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (menu.inert) trigger.click();
      menu.querySelector('button').focus();
    }
  };
  menu.onkeydown = event => {
    const items = [...menu.querySelectorAll('button')];
    const offset = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!offset) return;
    event.preventDefault();
    items[(items.indexOf(document.activeElement) + offset + items.length) % items.length].focus();
  };
  for (const button of $(side + '-langs').querySelectorAll('[data-lang]')) {
    button.onclick = () => {
      state.tone='translate';
      state[side === 'src' ? 'from' : 'to'] = button.dataset.lang;
      closeMenus();
      processText({ sound: true });
    };
  }
}
document.addEventListener('click', event => { if (!event.target.closest('.lang-more-wrap')) closeMenus(); });
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (document.querySelector('.lang-more-wrap.is-open')) closeMenus({ focus: true });
  else bridge?.close();
});
$('swap-btn').onclick = () => {
  const previousResult = ready ? result : '';
  state.tone='translate';
  [state.from, state.to] = [state.to, state.from];
  if (previousResult) source.value = previousResult;
  $('swap-btn').classList.toggle('is-rotated');
  audio.swap();
  processText();
};
function insertText(text) {
  if (!text) return toast(tr('В буфере обмена нет текста'));
  text = text.replace(/\r\n?/g, '\n');
  if (source.value.length + text.length - (source.selectionEnd-source.selectionStart) > source.maxLength)
    return toast(errors['draft-too-long']);
  source.setRangeText(text,source.selectionStart,source.selectionEnd,'end');
  source.focus();
  processText();
}
$('insert-btn').onclick = async () => {
  const current = version;
  try {
    const text = await (bridge ? bridge.readText() : navigator.clipboard.readText());
    if (current === version && !source.disabled) insertText(text);
  } catch { toast(tr('Не удалось прочитать буфер обмена')); }
};
source.addEventListener('paste', event => {
  if (!event.clipboardData) return;
  event.preventDefault();
  insertText(event.clipboardData.getData('text/plain'));
});
source.addEventListener('input', () => processText());
$('clear-btn').onclick = () => { source.value = ''; processText(); source.focus(); };
$('translate-btn').onclick = () => {
  state.tone = 'translate';
  processText({ sound: true });
};
$('copy-btn').onclick = async () => {
  if (!ready) return;
  try {
    if (bridge) await bridge.copyText(result);
    else await navigator.clipboard.writeText(result);
    audio.copy();
    toast(tr('Скопировано'));
  } catch { toast(tr('Не удалось скопировать. Выдели результат и нажми Ctrl+C.')); }
};
$('paste-btn').onclick = async () => {
  if (!ready) return;
  $('paste-btn').disabled = true;
  const ok = await bridge?.paste(result).catch(() => false);
  if (!ok) toast(tr('Не удалось вставить. Повтори или скопируй результат.'));
  sync();
};

function renderHistory() {
  const list = $('history-list');
  list.replaceChildren();
  if (!state.history.length) {
    const empty = document.createElement('span');
    empty.className = 'history-empty';
    empty.textContent = tr('История пока пуста — нажмите «В историю» или Ctrl+Enter.');
    list.append(empty);
  }
  for (const entry of state.history) {
    const button = document.createElement('button');
    button.className = 'history-item';
    button.type = 'button';
    for (const [className, text] of [['pair', `${entry.from.toUpperCase()} → ${entry.to.toUpperCase()}`], ['src', entry.text], ['dst', entry.result]]) {
      const span = document.createElement('span');
      span.className = 'history-item__' + className;
      span.textContent = text;
      button.append(span);
    }
    button.onclick = () => {
      Object.assign(state, { from: entry.from, to: entry.to, tone: entry.tone });
      source.value = entry.text;
      processText({ restored: entry.result });
    };
    list.append(button);
  }
}
$('save-hist-btn').onclick = () => {
  if (!ready) return;
  state.history.unshift({ from: state.from, to: state.to, tone: state.tone, text: source.value, result });
  state.history.length = Math.min(state.history.length, 6);
  renderHistory();
  toast(tr('Сохранено в историю'));
};
$('clear-hist-btn').onclick = () => { state.history = []; renderHistory(); toast(tr('История очищена')); };
source.onkeydown = event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); $('save-hist-btn').click(); }
};
document.addEventListener('pointerover', event => {
  const button = event.target.closest('button');
  if (button && !button.disabled && !button.contains(event.relatedTarget)) audio.hover();
});
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button && !button.disabled && !['copy-btn', 'swap-btn'].includes(button.id)) audio.select();
});
window.addEventListener('resize', updateSlider);
document.fonts.ready.then(updateSlider);

if (bridge) {
  document.body.classList.add('desktop');
  const grip = document.createElement('button');
  grip.className = 'translator-resize';
  grip.type = 'button';
  grip.ariaLabel = tr('Изменить размер окна');
  grip.title = tr('Потяни, чтобы изменить размер');
  document.querySelector('.translator-wrap').append(grip);
  let resizeGesture = null;
  grip.onpointerdown = event => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    resizeGesture = { id: event.pointerId, x: event.screenX, y: event.screenY, width: innerWidth, height: innerHeight };
    grip.setPointerCapture(event.pointerId);
  };
  grip.onpointermove = event => {
    if (!resizeGesture || event.pointerId !== resizeGesture.id) return;
    bridge.resize({ width: resizeGesture.width + event.screenX - resizeGesture.x, height: resizeGesture.height + event.screenY - resizeGesture.y });
  };
  const stopResize = () => { resizeGesture = null; };
  grip.onpointerup = stopResize;
  grip.onpointercancel = stopResize;
  grip.onlostpointercapture = stopResize;
  grip.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 10;
    bridge.resize({ width: innerWidth + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), height: innerHeight + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0) });
  };
  document.addEventListener('pointerdown', event => {
    if (event.button === 0 && !event.target.closest('.is-close, .translator-resize, #paste-btn')) bridge.focus();
  }, true);
  const close = document.createElement('button');
  close.className = 'is-close';
  close.textContent = '×';
  close.ariaLabel = tr('Закрыть');
  close.type = 'button';
  close.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    bridge.close();
  });
  document.querySelector('.capri-topbar').append(close);
  bridge.onOpen(({ translateTo, effects, motion } = {}) => {
    cancelWindowEffect?.();
    configureWindowEffects(effects);
    setMotion(motion);
    cancelWindowEffect = translatorArrival(document.querySelector('.translator-wrap'));
    source.value = '';
    source.disabled = true;
    $('paste-btn').hidden = true;
    Object.assign(state, { from: translateTo === 'ru' ? 'en' : 'ru', to: names[translateTo] ? translateTo : 'en', tone: 'fix' });
    cache.clear();
    processText();
    show(tr('Получаю текст…'));
  });
  bridge.onDraft(() => { source.disabled = false; source.value = ''; $('paste-btn').hidden = false; processText(); source.focus(); });
  bridge.onText(({ text }) => {
    source.disabled = false;
    source.value = text;
    $('paste-btn').hidden = false;
    processText();
  });
  bridge.onStart(({ mode }) => {
    cancel({ remote: false });
    operationVersion = version;
    source.disabled = false;
    state.tone = mode in labels ? mode : 'fix';
    show(tr('Обрабатываю…'));
  });
  bridge.onDone(({ text }) => { if (operationVersion === version) show(text, { success: true, sound: true }); });
  bridge.onError(({ error }) => { if (operationVersion === version) show(errors[error] || error); });
  bridge.onPasteError(() => toast(tr('Не удалось вставить. Повтори или скопируй результат.')));
  bridge.onShut?.(() => {
    cancel();
    closeMenus();
    cache.clear();
    cancelWindowEffect?.();
    cancelWindowEffect = translatorExit(document.querySelector('.translator-wrap'), () => bridge.closed());
  });
}
closeMenus();
renderHistory();
processText();
if (!bridge) document.querySelector('.translator-wrap').classList.remove('cp-pre');
