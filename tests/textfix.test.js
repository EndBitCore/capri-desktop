'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const { setImmediate: nextTurn } = require('node:timers/promises');

function fixture({ grabSelection, selectionBounds, chat, warm, pasteText, config, lang = 'ru', area = { x: 0, y: 0, width: 800, height: 600 } } = {}) {
  const events = [];
  const ipc = new EventEmitter();
  const handlers = new Map();
  let shortcut;
  let panel;
  class Panel extends EventEmitter {
    constructor() { super(); panel = this; }
    visible = false;
    focused = false;
    webContents = { send: (name, data) => events.push([name, data]) };
    setAlwaysOnTop() {}
    setMenu() {}
    async loadURL() { events.push(['load']); }
    isDestroyed() { return false; }
    isVisible() { return this.visible; }
    isFocused() { return this.focused; }
    setBounds(bounds) { this.bounds = bounds; }
    setFocusable() {}
    focus() { this.focused = true; events.push(['focus']); }
    showInactive() { this.visible = true; events.push(['show']); }
    hide() { this.visible = false; events.push(['hide']); }
  }
  const electron = {
    BrowserWindow: Panel,
    ipcMain: Object.assign(ipc, { handle: (name, fn) => handlers.set(name, fn) }),
    screen: {
      screenToDipPoint: point => point,
      getCursorScreenPoint: () => ({ x: 50, y: 50 }),
      getDisplayNearestPoint: () => ({ workArea: area }),
      getDisplayMatching: () => ({ workArea: area }),
    },
    clipboard: { readText: () => 'Тест\n第二行', writeText: (text) => events.push(['clipboard', text]) },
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
    lang: () => lang, pctools: { foreground: async () => 42, grabSelection, selectionBounds, pasteText },
  });
  textfix.register({ register: (_key, fn) => { shortcut = fn; return true; } });
  return { handlers, events, shortcut, ipc, get panel() { return panel; }, paste: handlers.get('tf:paste'), editDraft: handlers.get('tf:editDraft'), transform: textfix.transform };
}

test('close hides after the renderer finishes the exit', async () => {
  const f = fixture({ grabSelection: async () => ({ ok: true, text: 'Текст' }) });
  f.shortcut();
  await nextTurn();
  f.ipc.emit('tf:close');
  await nextTurn();
  assert.ok(f.events.some(([name]) => name === 'tf:shut'));
  f.ipc.emit('tf:closed', { sender: f.panel.webContents });
  await nextTurn();
  assert.equal(f.panel.isVisible(), false);
});

test('returning to the panel captures the external selection without clearing an empty draft', async () => {
  let captures = 0;
  const f = fixture({ grabSelection: async () => {
    captures++;
    return captures === 3 ? { ok: false } : { ok: true, text: captures === 1 ? 'Первый' : 'Новый' };
  } });
  f.shortcut();
  await nextTurn();
  f.ipc.emit('tf:keys');
  await nextTurn();
  assert.deepEqual(f.events.findLast(([name]) => name === 'tf:text'), ['tf:text', { text: 'Новый' }]);
  assert.equal(f.panel.isFocused(), true);
  f.ipc.emit('tf:keys');
  await nextTurn();
  assert.equal(captures, 2);
  f.panel.focused = false;
  f.panel.emit('blur');
  f.ipc.emit('tf:keys');
  await nextTurn();
  assert.equal(captures, 3);
  assert.deepEqual(f.events.findLast(([name]) => name === 'tf:text'), ['tf:text', { text: 'Новый' }]);
});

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

test('the editor appears while the clipboard is still resolving', async () => {
  const copied = Promise.withResolvers();
  const { events, shortcut } = fixture({
    grabSelection: async (_app, { onCopyStarted }) => {
      events.push(['copy-shortcut']);
      onCopyStarted();
      return copied.promise;
    },
  });
  shortcut();
  await nextTurn();
  assert.deepEqual(events.map(([name]) => name), ['copy-shortcut', 'load', 'show', 'tf:open']);
  copied.resolve({ ok: true, text: 'Выделенный текст' });
  await nextTurn();
  assert.deepEqual(events.at(-1), ['tf:text', { text: 'Выделенный текст' }]);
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
  assert.deepEqual(await editDraft({}, 'fix', 'привет !'), { text: 'Привет!' });
  shortcut();
  assert.equal(captures, 1);
  assert.deepEqual(await editDraft({}, 'translate', 'Привет!'), { text: 'Hello!' });
  assert.equal(events.filter(([name]) => name === 'tf:draft').length, 1);
  assert.ok(!events.some(([name]) => name === 'hide'));
});

test('a draft can be pasted into the window that was active when the panel opened', async () => {
  const inserted = [];
  const f = fixture({
    grabSelection: async () => ({ ok: false }),
    pasteText: async (text, target) => { inserted.push({ text, target }); return { ok: true }; },
  });
  f.shortcut();
  await nextTurn();
  assert.ok(f.events.some(([name]) => name === 'tf:draft'));
  assert.equal(await f.paste({}, 'Draft text'), true);
  assert.deepEqual(inserted, [{ text: 'Draft text', target: 42 }]);
});

test('pasting the corrected result cancels a competing selection capture', async () => {
  const pendingCapture = Promise.withResolvers();
  const inserted = [];
  let captures = 0;
  const f = fixture({
    grabSelection: async () => ++captures === 1 ? { ok: true, text: 'Original' } : pendingCapture.promise,
    pasteText: async (text, target) => { inserted.push({ text, target }); return { ok: true }; },
  });
  f.shortcut();
  await nextTurn();
  f.ipc.emit('tf:keys');
  await nextTurn();
  assert.equal(await f.paste({}, 'Corrected'), true);
  pendingCapture.resolve({ ok: true, text: 'Another selection' });
  await nextTurn();
  assert.deepEqual(inserted, [{ text: 'Corrected', target: 42 }]);
  assert.deepEqual(f.events.findLast(([name]) => name === 'tf:text'), ['tf:text', { text: 'Original' }]);
  assert.equal(f.panel.isFocused(), false);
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

test('fix normalizes punctuation, spacing, dashes and case without the model', async () => {
  const { transform } = fixture({ chat: async () => assert.fail('Unexpected model request') });
  const updates = [];
  assert.equal(await transform('fix', ' ми їдемо  до Києва !\nthe meeting - tomorrow.', update => updates.push(update)),
    'Ми їдемо до Києва!\nThe meeting — tomorrow.');
  assert.equal(updates.at(-1), 'Ми їдемо до Києва!\nThe meeting — tomorrow.');
});

test('model rewrites remove wrappers and long dashes', async () => {
  const source = 'Привет, будут новости завтра.';
  const corrected = 'Привет, завтра будут новости. «Скоро» — это сегодня или завтра?';
  const expected = 'Привет, завтра будут новости. "Скоро" – это сегодня или завтра?';
  const updates = [];
  const { transform } = fixture({ chat: async (_provider, _cfg, { messages }, onDelta) => {
    assert.match(messages[0].content, /Rewrite the text so it reads clearer/);
    assert.match(messages[0].content, /Prefer commas, full stops or a small rewrite over long dashes/);
    assert.equal(messages[1].content, source);
    onDelta('<<<\n' + corrected);
    onDelta('\n>>>');
    return `<text>${corrected}</text>`;
  } });
  assert.equal(await transform('better', source, update => updates.push(update)), expected);
  assert.equal(updates.at(-1), expected);
});

test('the “more” mode expands a short phrase carefully and gives the model room', async () => {
  const source = 'Завтра в 10.';
  const expanded = 'Давайте встретимся завтра в 10.';
  let captured;
  const { transform } = fixture({ chat: async (_provider, _cfg, options) => {
    captured = options;
    assert.match(options.messages[0].content, /expand it just enough/);
    assert.match(options.messages[0].content, /do not invent context, reasons, details or claims/i);
    return expanded;
  } });
  assert.equal(await transform('better', source), expanded);
  assert.ok(captured.maxTokens > source.length);
});

test('proofreading preserves literal brackets, dashes and quotations inside code', async () => {
  const source = 'Пример: `a <<< "«—»" >>> b`, условие x < 10, тег <p>.';
  const { transform } = fixture({ chat: async () => assert.fail('Unexpected model request') });
  assert.equal(await transform('fix', source), source);
  const code = '```html\n<p title="«—»">пример  ,текст</p>\n```';
  assert.equal(await transform('fix', code), code);
  assert.equal(await transform('fix', 'цена 3,14 ; встреча в 18:00. https://example.com/a.b'),
    'Цена 3,14; встреча в 18:00. https://example.com/a.b');
});

test('DeepSeek rewrites disable reasoning so the output budget is available for the edit', async () => {
  let captured;
  const { transform } = fixture({ config: { provider: 'deepseek' }, chat: async (_provider, _cfg, options) => {
    captured = options;
    return 'Исправленный текст.';
  } });
  assert.equal(await transform('better', 'Исправленый текст.'), 'Исправленный текст.');
  assert.deepEqual(captured.extra, { thinking: { type: 'disabled' } });
});

test('rewriting rejects Ukrainian model drift for Russian text before it can be pasted', async () => {
  const { transform } = fixture({ chat: async () => 'Ми їдемо до Києва завтра.' });
  await assert.rejects(transform('better', 'Мы едем в город завтра.'), { code: 'language-drift' });
});

test('rewriting retries if the model switches to Ukrainian without using distinctive letters', async () => {
  let calls = 0;
  const { transform } = fixture({ chat: async () => ++calls === 1 ? 'Добрий день, дякую!' : 'Добрый день, спасибо!' });
  assert.equal(await transform('better', 'Добрый ден, спасибо!'), 'Добрый день, спасибо!');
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
  const draft = 'привет, как дела ?';
  assert.deepEqual(await editDraft({}, 'fix', draft), { text: 'Привет, как дела?' });
  assert.deepEqual(await editDraft({}, 'layout', text), { text: 'привет как дела' });
  assert.deepEqual(await editDraft({}, 'layout', 'Ghbdtn!'), { text: 'Привет!' });
  assert.deepEqual(await editDraft({}, 'layout', 'Привет!'), { text: 'Ghbdtn!' });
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
  for (const [tone, instruction] of [['formal', /professional, businesslike/], ['short', /concise/]]) {
    assert.deepEqual(await editDraft({}, 'translate', 'Bonjour !', { from: 'fr', to: 'de', tone }), { text: 'Guten Morgen!' });
    assert.match(prompts.at(-1), instruction);
  }
  assert.deepEqual(await editDraft({}, 'translate', 'Bonjour !', { from: 'fr', to: 'fr' }), { error: 'same-language' });
  assert.equal(prompts.length, 3);
});

test('editor centers its first opening and restores saved bounds inside the display', async () => {
  const first = fixture({ area: { x: 0, y: 0, width: 1920, height: 1080 }, grabSelection: async () => ({ ok: false }) });
  first.shortcut();
  await nextTurn();
  assert.deepEqual(first.panel.bounds, { x: 510, y: 245, width: 900, height: 590 });
  const restored = fixture({ area: { x: 0, y: 0, width: 1920, height: 1080 }, config: { textfixBounds: { x: 30, y: 40, width: 960, height: 650 } }, grabSelection: async () => ({ ok: false }) });
  restored.shortcut();
  await nextTurn();
  assert.deepEqual(restored.panel.bounds, { x: 30, y: 40, width: 960, height: 650 });
});

test('resize rejects foreign senders and clamps the editor to its readable minimum', async () => {
  const f = fixture({ area: { x: 0, y: 0, width: 1920, height: 1080 }, grabSelection: async () => ({ ok: false }) });
  f.shortcut();
  await nextTurn();
  f.panel.getBounds = () => ({ x: 100, y: 100, width: 900, height: 590 });
  f.panel.setSize = (width, height) => { f.panel.resizedTo = { width, height }; };


  // Invalid requests must return before looking up any display.
  f.ipc.emit('tf:resize', { sender: {} }, { width: 10, height: 10 });
  f.ipc.emit('tf:resize', { sender: f.panel.webContents }, { width: NaN, height: 10 });
  assert.equal(f.panel.resizedTo, undefined);
  f.ipc.emit('tf:resize', { sender: f.panel.webContents }, { width: 10, height: 10 });
  assert.deepEqual(f.panel.resizedTo, { width: 900, height: 590 });
});



test('clipboard actions preserve the selection and reject other windows', async () => {
  let grabs=0;
  const f=fixture({grabSelection:async()=>{grabs++;return {ok:true,text:'Текст'};}});
  await f.shortcut();
  await nextTurn();
  const event={sender:f.panel.webContents};
  f.ipc.emit('tf:focus',event);
  const read=f.handlers.get('tf:readText'),write=f.handlers.get('tf:copyText');
  assert.equal(read(event),'Тест\n第二行');
  write(event,'Привет 🌙');
  assert.deepEqual(f.events.at(-1),['clipboard','Привет 🌙']);
  assert.equal(grabs,1);
  assert.throws(()=>read({sender:{}}));
  assert.throws(()=>write({sender:{}},'x'));
});

test('editor proofreading, business and short modes ask the configured model without translation',async()=>{
 const prompts=[];
 const f=fixture({grabSelection:async()=>({ok:false}),chat:async(_p,_cfg,{messages})=>{
   prompts.push(messages[0].content);return 'Проверили текст.';
 }});
 await f.shortcut();await nextTurn();
 for(const mode of ['proofread','formal','better','short']){
   const reply=await f.editDraft({},mode,'Проверили текс',{from:'ru',to:'en'});
   assert.equal(reply.text,'Проверили текст.');
 }
 assert.match(prompts[0],/spelling/);assert.match(prompts[1],/business/);assert.match(prompts[2],/expand it just enough/);assert.match(prompts[3],/shorter/);
});

test('translator stays above a selection on the left monitor and flips below near the top', async () => {
  for (const [y, expected] of [[850, 248], [50, 82]]) {
    const f = fixture({
      area: { x: -1920, y: 0, width: 1920, height: 1080 },
      selectionBounds: async () => ({ x: -960, y, bottom: y + 20 }),
      grabSelection: async () => ({ ok: true, text: 'Текст' }),
    });
    f.shortcut();
    await nextTurn();
    assert.deepEqual(f.panel.bounds, { x: -1410, y: expected, width: 900, height: 590 });
  }
});
