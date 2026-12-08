import { applyTheme } from './themes.mjs';
import { icon } from './icons.js';
import { setMotion, sfx } from './cpfx.js';
import { closeDropdown, enhanceDropdown, refreshDropdown } from './dropdown.mjs';
import { windowArrival, sharpExit, configureWindowEffects } from './window-effects.mjs';

const tf = window.tf;
const $ = id => document.getElementById(id);
const draft = $('draft');
let muted = false;
$('box').addEventListener('pointerover', event => {
  const control = event.target.closest('button, select');
  if (!muted && control && !control.disabled && !control.contains(event.relatedTarget)) sfx.hover();
});
$('box').addEventListener('click', event => {
  const control = event.target.closest('button');
  if (!muted && control && !control.disabled && !control.classList.contains('capri-select-trigger')) sfx.click();
});
const resultField = $('result');
const from = $('from');
const to = $('to');
const T = {
  ru: {
    title: 'Правка текста', commands: 'Действия с текстом', placeholder: 'Напиши или вставь текст',
    editor: 'Редактор', translator: 'Переводчик', draft: 'Текст', source: 'Исходный текст', result: 'Перевод',
    from: 'С какого языка', to: 'На какой язык', detect: 'Определить автоматически', auto: 'Авто',
    swap: 'Поменять языки местами', translate: 'Перевести', close: 'Закрыть',
    resultPlaceholder: 'Здесь появится перевод', sameLanguage: 'Выбери разные языки.',
    copy: 'Копировать', copied: 'Скопировано', paste: 'Вставить', loading: 'Получаю текст…',
    modes: { fix: 'Исправить', layout: 'Раскладка', better: 'Понятнее', short: 'Короче', polite: 'Вежливее' },
    working: 'Обрабатываю…', done: 'Готово', same: 'Изменений нет',
    errors: { nobrain: 'Запусти модель в Mainframe.', 'language-drift': 'Модель изменила язык. Попробуй ещё раз.', 'empty-result': 'Модель вернула пустой результат.', 'draft-too-long': 'Сократи текст до 12 000 символов.' },
    pasteError: 'Не удалось вставить. Можно повторить или скопировать текст.',
  },
  en: {
    title: 'Edit text', commands: 'Text actions', placeholder: 'Type or paste text',
    editor: 'Editor', translator: 'Translator', draft: 'Text', source: 'Source text', result: 'Translation',
    from: 'From', to: 'To', detect: 'Detect automatically', auto: 'Auto',
    swap: 'Swap languages', translate: 'Translate', close: 'Close',
    resultPlaceholder: 'The translation will appear here', sameLanguage: 'Choose different languages.',
    copy: 'Copy', copied: 'Copied', paste: 'Paste', loading: 'Getting text…',
    modes: { fix: 'Fix mistakes', layout: 'Layout', better: 'Clearer', short: 'Shorter', polite: 'Politer' },
    working: 'Working…', done: 'Done', same: 'No changes',
    errors: { nobrain: 'Start a model in Mainframe.', 'language-drift': 'The model changed the language. Try again.', 'empty-result': 'The model returned an empty result.', 'draft-too-long': 'Shorten the text to 12,000 characters.' },
    pasteError: 'Could not paste. Try again or copy the text.',
  },
};
let t = T.ru;
let request = 0;
let working = false;
let translating = false;
let captured = false;
let pasting = false;
let original = '';
let revision = 0;
let operationRevision = 0;
let cancelArrival = null;
let cancelExit = null;
const modeIcons = { fix: 'grammar', layout: 'keyboard', better: 'textEdit', short: 'rewrite', polite: 'speech' };

function state(text) { $('state').textContent = text; }
function output() { return translating ? resultField.value : draft.value; }
function sameLanguage() { return from.value !== 'auto' && from.value === to.value; }
function buttons() {
  const empty = draft.disabled || !draft.value.trim();
  for (const button of $('modes').children) button.disabled = empty || working;
  const noOutput = draft.disabled || !output();
  $('copy').disabled = noOutput;
  $('paste').hidden = !captured;
  $('paste').disabled = noOutput || working || pasting;
  $('translate').disabled = empty || working || sameLanguage();
  from.disabled = to.disabled = working;
  $('swap').disabled = working || from.value === 'auto' || to.value === 'auto' || sameLanguage();
}
function setView(showTranslation) {
  closeDropdown();
  translating = showTranslation;
  $('box').classList.toggle('translating', translating);
  $('editor-tab').setAttribute('aria-pressed', String(!translating));
  $('translator-tab').setAttribute('aria-pressed', String(translating));
  $('languages').hidden = $('translation').hidden = $('translate').hidden = !translating;
  $('editor-actions').hidden = translating;
  $('paste').classList.toggle('hot', !translating);
  $('draft-label').textContent = translating ? t.source : t.draft;
  if (!working && !draft.disabled) state(translating && sameLanguage() ? t.sameLanguage : '');
  buttons();
}
function fillLanguages(languages, target) {
  const names = new Intl.DisplayNames([document.documentElement.lang], { type: 'language' });
  for (const [select, label] of [[from, t.detect], [to, t.auto]]) {
    select.replaceChildren(new Option(label, 'auto'), ...languages.map(code => new Option(names.of(code), code)));
  }
  to.value = languages.includes(target) ? target : 'auto';
  const play = () => { if (!muted) sfx.click(); };
  for (const select of [from, to]) enhanceDropdown(select, { click: play, step: play });
}
function resetTranslation() {
  resultField.value = '';
  state(translating && sameLanguage() ? t.sameLanguage : '');
  buttons();
}
function renderModes() {
  $('modes').replaceChildren(...Object.entries(t.modes).map(([mode, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    const text = document.createElement('span');
    text.textContent = label;
    button.append(icon(modeIcons[mode]), text);
    button.dataset.mode = mode;
    button.onclick = () => edit(mode);
    return button;
  }));
  buttons();
}
function markAction(mode) {
  for (const button of $('modes').children) button.classList.toggle('on', button.dataset.mode === mode);
}
function cancel() {
  request++;
  revision++;
  working = false;
  tf.cancelDraft();
  buttons();
}
async function edit(mode) {
  const text = draft.value;
  const translation = mode === 'translate';
  if (draft.disabled || !text.trim() || working || (translation && sameLanguage())) return;
  const current = ++request;
  working = true;
  if (!translation) markAction(mode);
  buttons();
  state(t.working);
  const start = draft.selectionStart;
  const end = draft.selectionEnd;
  const selected = !translation && start !== end;
  const input = selected ? text.slice(start, end) : text;
  const languages = translation ? { from: from.value, to: to.value } : undefined;
  const result = await tf.editDraft(mode, input, languages).catch(error => ({ error: error.message }));
  if (current !== request) return;
  working = false;
  if (result.error) {
    state(result.error === 'stopped' ? '' : result.error === 'same-language' ? t.sameLanguage : t.errors[result.error] || result.error);
  } else {
    if (translation) resultField.value = result.text;
    else {
      draft.value = selected ? text.slice(0, start) + result.text + text.slice(end) : result.text;
      if (draft.value !== text) resultField.value = '';
      revision++;
    }
    state(result.text === input ? t.same : t.done);
  }
  buttons();
  if (!translation && !translating) {
    draft.focus();
    if (selected && !result.error) draft.setSelectionRange(start, start + result.text.length);
  }
}
draft.addEventListener('input', () => { cancel(); resetTranslation(); });
$('editor-tab').onclick = () => setView(false);
$('translator-tab').onclick = () => setView(true);
$('translate').onclick = () => edit('translate');
from.onchange = to.onchange = resetTranslation;
$('swap').onclick = () => {
  closeDropdown();
  [from.value, to.value] = [to.value, from.value];
  refreshDropdown(from);
  refreshDropdown(to);
  resetTranslation();
};
$('x').onclick = () => tf.close();
$('copy').onclick = () => { tf.copyText(output()); state(t.copied); };
$('paste').onclick = async () => {
  pasting = true;
  buttons();
  const ok = await tf.paste(output()).catch(() => false);
  pasting = false;
  state(ok ? t.done : t.pasteError);
  buttons();
};
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') tf.close();
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    edit(translating ? 'translate' : 'fix');
  }
});
tf.onTheme?.(applyTheme);
tf.onOpen(({ lang = 'ru', theme, motion, languages = [], translateTo, effects } = {}) => {
  cancelArrival?.();
  cancelExit?.();
  cancelExit = null;
  setMotion(motion);
  configureWindowEffects(effects);
  muted = Boolean(effects?.muted);
  request++;
  revision++;
  working = false;
  captured = false;
  pasting = false;
  t = T[lang] || T.en;
  document.documentElement.lang = lang;
  if (theme) applyTheme(theme);
  $('title').textContent = t.title;
  $('commands').textContent = t.commands;
  $('editor-tab').textContent = t.editor;
  $('translator-tab').replaceChildren(icon('translate'), document.createTextNode(t.translator));
  $('from-label').textContent = t.from;
  $('to-label').textContent = t.to;
  $('result-label').textContent = t.result;
  $('swap').ariaLabel = $('swap').title = t.swap;
  $('x').ariaLabel = t.close;
  $('translate').textContent = t.translate;
  $('copy').textContent = t.copy;
  $('paste').textContent = t.paste;
  draft.placeholder = t.placeholder;
  resultField.placeholder = t.resultPlaceholder;
  resultField.value = '';
  draft.value = '';
  draft.disabled = true;
  state(t.loading);
  fillLanguages(languages, translateTo);
  renderModes();
  setView(false);
  cancelArrival = windowArrival($('box'), { fromCenter: true });
});
tf.onDraft(() => {
  draft.disabled = false;
  draft.value = '';
  state('');
  buttons();
  draft.focus();
});
tf.onText(({ text }) => {
  original = text;
  captured = true;
  draft.value = text;
  draft.disabled = false;
  state('');
  buttons();
});
tf.onStart(({ mode }) => {
  working = true;
  operationRevision = revision;
  state(t.working);
  markAction(mode);
  buttons();
});
tf.onDone(({ text }) => {
  if (operationRevision !== revision) return;
  working = false;
  if (text.trim() && text !== draft.value) {
    draft.value = text;
    resultField.value = '';
  }
  state(text === original ? t.same : t.done);
  buttons();
});
tf.onError(({ error }) => {
  working = false;
  state(t.errors[error] || error);
  buttons();
});
tf.onPasteError(() => { state(t.pasteError); buttons(); });
tf.onShut?.(() => {
  closeDropdown();
  request++;
  working = false;
  cancelArrival?.();
  cancelArrival = null;
  cancelExit = sharpExit($('box'), () => tf.closed(), { sound: false });
});
