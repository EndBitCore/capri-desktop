'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const { setImmediate: nextTurn } = require('node:timers/promises');

function fixture({ grabSelection, chat, warm, pasteText, config, lang = 'ru' } = {}) {
  const events = [];
  const ipc = new EventEmitter();
  const handlers = new Map();
  let shortcut;
  class Panel extends EventEmitter {
    visible = false;
    focused = false;
    webContents = { send: (name, data) => events.push([name, data]) };
    setAlwaysOnTop() {}
    setMenu() {}
    async loadURL() { events.push(['load']); }
    isDestroyed() { return false; }
    isVisible() { return this.visible; }
    isFocused() { return this.focused; }
    setBounds() {}
    setFocusable() {}
    focus() { this.focused = true; events.push(['focus']); }
    showInactive() { this.visible = true; events.push(['show']); }
    hide() { this.visible = false; events.push(['hide']); }
  }
  const electron = {
    BrowserWindow: Panel,
    ipcMain: Object.assign(ipc, { handle: (name, fn) => handlers.set(name, fn) }),
    screen: {
      getCursorScreenPoint: () => ({ x: 50, y: 50 }),
      getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }),
    },
    clipboard: { writeText: (text) => events.push(['clipboard', text]) },
  };
  const load = Module._load;
  delete require.cache[require.resolve('../src/main/textfix')];
  Module._load = (name, ...args) => name === 'electron' ? electron : load.call(Module, name, ...args);
  let textfix;
  try { textfix = require('../src/main/textfix'); }
  finally { Module._load = load; }
  textfix.init({
    config: { load: () => ({ provider: 'test', ...(config || {}) }) }, pickModel: () => 'editor', llmConfig: () => ({}),
    llm: { chat: chat || (async () => 'Исправлено.'), warm }, thoughts: { add() {} },
    lang: () => lang, pctools: { foreground: async () => 42, grabSelection, pasteText },
  });
  textfix.register({ register: (_key, fn) => { shortcut = fn; return true; } });
  return { events, shortcut, ipc, paste: handlers.get('tf:paste'), editDraft: handlers.get('tf:editDraft'), transform: textfix.transform };
}

test('the hotkey transfers the entire selection as-is without starting the model', async () => {
  const text = '  Текст с апечаткой.\n'.repeat(650);
  const firstCopy = Promise.withResolvers();
  const nextText = '  Новое выделение.  ';
  let captures = 0;
  let modelCalls = 0;
  const { events, shortcut } = fixture({
    grabSelection: async (_app, { maxChars }) => {
      captures++;
      events.push(['capture']);
      const selected = captures === 1 ? await firstCopy.promise : nextText;
      return { ok: true, text: selected.slice(0, maxChars) };
    },
    chat: async () => { modelCalls++; return 'Исправлено.'; },
    warm: () => { modelCalls++; },
  });
  shortcut();
  shortcut();
  await nextTurn();
  assert.deepEqual(events, [['capture']]);
  firstCopy.resolve(text);
  await nextTurn();
  assert.equal(captures, 1);
  assert.deepEqual(events.map(([name]) => name), ['capture', 'load', 'show', 'tf:open', 'tf:text']);
  assert.deepEqual(events.at(-1), ['tf:text', { text }]);
  shortcut();
  await nextTurn();
  assert.equal(captures, 2);
  assert.deepEqual(events.at(-1), ['tf:text', { text: nextText }]);
  assert.equal(modelCalls, 0);
});

test('opening without a selection focuses a draft and keeps it open across edits', async () => {
  let captures = 0;
  const { events, shortcut, editDraft } = fixture({
    grabSelection: async () => { captures++; return { ok: false }; },
    chat: async (_provider, _cfg, { messages }) => messages[0].content.includes('Translate into English') ? 'Hello!' : 'Привет!',
  });
  shortcut();
  await nextTurn();
  assert.deepEqual(events.slice(-2), [['focus'], ['tf:draft', {}]]);
  assert.deepEqual(await editDraft({}, 'fix', 'Превет!'), { text: 'Привет!' });
  shortcut();
  assert.equal(captures, 1);
  assert.deepEqual(await editDraft({}, 'translate', 'Привет!'), { text: 'Hello!' });
  assert.equal(events.filter(([name]) => name === 'tf:draft').length, 1);
  assert.ok(!events.some(([name]) => name === 'hide'));
});

test('a failed paste keeps the captured text available', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let pastes = 0;
  const { events, shortcut, ipc, paste } = fixture({
    grabSelection: async () => ({ ok: true, text: 'Текст.' }),
    pasteText: async (text, target) => {
      assert.equal(text, 'Текст.');
      assert.equal(target, 42);
      return ++pastes === 1 ? { ok: false, error: 'closed' } : { ok: true };
    },
  });
  shortcut();
  await nextTurn();
  assert.equal(await paste(), false);
  assert.equal(events.at(-1)[0], 'tf:pasteError');
  ipc.emit('tf:copy');
  assert.deepEqual(events.at(-1), ['clipboard', 'Текст.']);
  const retry = paste();
  await nextTurn();
  t.mock.timers.tick(200);
  assert.equal(await retry, true);
  assert.ok(!events.some(([name]) => name === 'hide'));
});

test('fix keeps Ukrainian and English source text even when the UI language is Russian', async () => {
  const { transform } = fixture({ chat: async (_provider, _cfg, request) => {
    const source = request.messages[1].content;
    return source.includes('ї') ? 'Ми їдемо до Києва завтра.' : 'The meeting starts at nine tomorrow.';
  } });
  assert.equal(await transform('fix', 'Ми їдемо до Києва завтра.'), 'Ми їдемо до Києва завтра.');
  assert.equal(await transform('fix', 'The meeting starts at nine tomorrow.'), 'The meeting starts at nine tomorrow.');
});

test('proofreading asks for natural edits and removes model wrappers and long dashes', async () => {
  const source = 'Привет, будут новости завтра.';
  const corrected = 'Привет, завтра будут новости. «Скоро» — это сегодня или завтра?';
  const expected = 'Привет, завтра будут новости. "Скоро" – это сегодня или завтра?';
  const updates = [];
  const { transform } = fixture({ chat: async (_provider, _cfg, { messages }, onDelta) => {
    assert.match(messages[0].content, /Smooth awkward phrases with small edits/);
    assert.match(messages[0].content, /Prefer commas, full stops or a small rewrite over long dashes/);
    assert.equal(messages[1].content, source);
    onDelta('<<<\n' + corrected);
    onDelta('\n>>>');
    return `<text>${corrected}</text>`;
  } });
  assert.equal(await transform('fix', source, update => updates.push(update)), expected);
  assert.equal(updates.at(-1), expected);
});

test('proofreading preserves literal brackets, dashes and quotations inside code', async () => {
  const source = 'Пример: `a <<< "«—»" >>> b`, условие x < 10, тег <p>.';
  const { transform } = fixture({ chat: async () => source });
  assert.equal(await transform('fix', source), source);
  const code = '```html\n<p title="«—»">Пример</p>\n```';
  const codeEditor = fixture({ chat: async () => code });
  assert.equal(await codeEditor.transform('fix', code), code);
});

test('DeepSeek text correction disables reasoning so the output budget is available for the edit', async () => {
  let captured;
  const { transform } = fixture({ config: { provider: 'deepseek' }, chat: async (_provider, _cfg, options) => {
    captured = options;
    return 'Исправленный текст.';
  } });
  assert.equal(await transform('fix', 'Исправленый текст.'), 'Исправленный текст.');
  assert.deepEqual(captured.extra, { thinking: { type: 'disabled' } });
});

test('fix rejects Ukrainian model drift for Russian text before it can be pasted', async () => {
  const { transform } = fixture({ chat: async () => 'Ми їдемо до Києва завтра.' });
  await assert.rejects(transform('fix', 'Мы едем в город завтра.'), { code: 'language-drift' });
});

test('proofreading retries if the model switches to Ukrainian without using distinctive letters', async () => {
  let calls = 0;
  const { transform } = fixture({ chat: async () => ++calls === 1 ? 'Добрий день, дякую!' : 'Добрый день, спасибо!' });
  assert.equal(await transform('fix', 'Добрый ден, спасибо!'), 'Добрый день, спасибо!');
  assert.equal(calls, 2);
});

test('translate auto sends Russian to English, honors explicit English, and rejects Russian output', async () => {
  const requests = [];
  const { transform } = fixture({
    config: { translateTo: 'auto' },
    chat: async (_provider, _cfg, request) => { requests.push(request); return 'We are going to the city tomorrow.'; },
  });
  await transform('translate', 'Мы едем в город завтра.');
  assert.match(requests[0].messages[0].content, /Translate the text into English/);

  const explicit = fixture({
    config: { translateTo: 'en' },
    chat: async (_provider, _cfg, request) => { requests.push(request); return 'We are going to the city tomorrow.'; },
  });
  await explicit.transform('translate', 'Мы едем в город завтра.');
  assert.match(requests[1].messages[0].content, /Translate the text into English/);

  await transform('translate', 'Привет');
  assert.match(requests[2].messages[0].content, /into English/);
  const requested = fixture({
    config: { translateTo: 'ru' },
    chat: async (_provider, _cfg, request) => { requests.push(request); return 'Hello.'; },
  });
  assert.equal(await requested.transform('translate', 'Привет', undefined, null, 'переведи на английский'), 'Hello.');
  assert.match(requests[3].messages[0].content, /into English/);

  const wrong = fixture({ config: { translateTo: 'en' }, chat: async () => 'Мы едем в город завтра.' });
  await assert.rejects(wrong.transform('translate', 'Мы едем в город завтра.'), { code: 'language-drift' });
});

test('proofreading and layout remain available as explicit editor actions', async () => {
  const text = 'ghbdtn rfr ltkf';
  const { events, shortcut, editDraft } = fixture({ grabSelection: async () => ({ ok: true, text }), chat: async () => 'Привет, как дела?' });
  shortcut();
  await nextTurn();
  assert.deepEqual(events.at(-1), ['tf:text', { text }]);
  const draft = 'Превет, как дела?';
  assert.deepEqual(await editDraft({}, 'fix', draft), { text: 'Привет, как дела?' });
  assert.deepEqual(await editDraft({}, 'layout', text), { text: 'привет как дела' });
});

test('the editor sends the selected language pair and refuses identical languages', async () => {
  const prompts = [];
  const { events, shortcut, editDraft } = fixture({
    config: { translateTo: 'ru' },
    grabSelection: async () => ({ ok: false }),
    chat: async (_provider, _cfg, { messages }) => {
      prompts.push(messages[0].content);
      return 'Guten Morgen!';
    },
  });
  shortcut();
  await nextTurn();
  const opened = events.find(([name]) => name === 'tf:open')[1];
  assert.equal(opened.translateTo, 'ru');
  assert.ok(opened.languages.includes('de'));
  assert.deepEqual(await editDraft({}, 'translate', 'Bonjour !', { from: 'fr', to: 'de' }), { text: 'Guten Morgen!' });
  assert.match(prompts[0], /The source language is French/);
  assert.match(prompts[0], /Translate the text into German/);
  assert.deepEqual(await editDraft({}, 'translate', 'Bonjour !', { from: 'fr', to: 'fr' }), { error: 'same-language' });
  assert.equal(prompts.length, 1);
});
