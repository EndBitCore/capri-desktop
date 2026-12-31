'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const { setImmediate: nextTurn } = require('node:timers/promises');

function fixture({ grabSelection, selectionBounds, chat, warm, replaceSelectedText, showResult, copyResult, onReplace, config, foreground = async () => 42, lang = 'ru', area = { x: 0, y: 0, width: 800, height: 600 } } = {}) {
  const electron = { screen: { screenToDipPoint: point => point, getDisplayNearestPoint: () => ({scaleFactor:1}) } };
  const load = Module._load;
  delete require.cache[require.resolve('../src/main/textfix')];
  Module._load = (name, ...args) => name === 'electron' ? electron : load.call(Module, name, ...args);
  let textfix;
  try { textfix = require('../src/main/textfix'); }
  finally { Module._load = load; }
  textfix.init({
    config: { load: () => ({ provider: 'test', ...(config || {}) }) }, pickModel: () => 'editor', llmConfig: () => ({}),
    llm: { chat: chat || (async () => 'Исправлено.'), warm }, thoughts: { add() {} },
    showResult, copyResult, onReplace, lang: () => lang, pctools: { foreground, grabSelection, replaceSelectedText,
      selectionBounds: async () => ({controlId:'field', ...await selectionBounds?.()}),
    },
  });
  return textfix;
}

test('wheel translates the selection into the requested language and pastes into the source', async () => {
  const calls = [];
  const service = fixture({
    selectionBounds: async () => ({editable:true}),
    grabSelection: async () => ({ok:true,text:'Добрый день'}),
    chat: async (_,cfg,request) => {
      assert.match(request.messages[0].content,/into German/);
      return 'Guten Tag';
    },
    replaceSelectedText: async (...args) => { calls.push(args); return {ok:true}; }
  });
  assert.equal((await service.direct({mode:'translate',lang:'de'})).changed,true);
  assert.deepEqual(calls,[['Guten Tag',{hwnd:42,controlId:'field',sourceText:'Добрый день'}]]);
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
    assert.match(messages[0].content, /Preserve literal code, markup, URLs and formulas/);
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


test('wheel fix uses model proofreading rather than only local punctuation', async () => {
  const pasted = [];
  const service = fixture({
    selectionBounds: async () => ({editable:true}),
    grabSelection: async () => ({ ok:true, text:'Я не успеваю сделат задачу.' }),
    chat: async (_,cfg,request) => {
      assert.match(request.messages[0].content, /Correct actual spelling, grammar/);
      return 'Я не успеваю сделать задачу.';
    },
    replaceSelectedText: async (...args) => { pasted.push(args); return {ok:true}; }
  });
  assert.equal((await service.direct({mode:'fix'})).changed,true);
  assert.deepEqual(pasted,[['Я не успеваю сделать задачу.',{hwnd:42,controlId:'field',sourceText:'Я не успеваю сделат задачу.'}]]);
});

test('translation into Japanese retries Latin output instead of pasting it', async () => {
  let calls = 0;
  const service = fixture({chat: async () => ++calls === 1 ? 'Good morning' : 'おはようございます'});
  assert.equal(await service.transform('translate','Доброе утро',undefined,null,'',{to:'ja'}),'おはようございます');
  assert.equal(calls,2);
});


test('wheel copies a read-only translation without sending Paste or showing a popup', async () => {
  const copied = [];
  const service = fixture({
    selectionBounds: async () => ({ editable:false, x:100, y:120, bottom:142, width:200 }),
    grabSelection: async () => ({ok:true,text:'Добрый день'}),
    chat: async () => 'Good afternoon',
    replaceSelectedText: async () => assert.fail('Read-only article must not receive Paste'),
    showResult: async () => assert.fail('Wheel must not open a popup'),
    copyResult: async text => { copied.push(text); },
  });
  const result = await service.direct({mode:'translate',lang:'en'});
  assert.equal(result.copied,true);
  assert.equal(result.changed,false);
  assert.deepEqual(copied,['Good afternoon']);
});

test('editable selection receives translated text and an unknown selection copies the result', async () => {
  let editable = true, pasted = 0, copied = 0;
  const service = fixture({
    selectionBounds: async () => ({editable}),
    grabSelection: async () => ({ok:true,text:'Добрый день'}),
    chat: async () => 'Good afternoon',
    replaceSelectedText: async () => { pasted++; return {ok:true}; },
    showResult: async () => assert.fail('Wheel must not open a popup'),
    copyResult: async () => { copied++; },
  });
  assert.equal((await service.direct({mode:'translate',lang:'en'})).changed,true);
  editable = null;
  assert.equal((await service.direct({mode:'translate',lang:'en'})).copied,true);
  assert.equal(pasted,1);
  assert.equal(copied,1);
});


test('selection icon displays a result even for an editable field, while wheel copies read-only results without a window', async () => {
  let editable = true, shown = 0;
  const copied = [];
  const service = fixture({
    selectionBounds: async () => ({ editable }),
    grabSelection: async () => ({ok:true,text:'Добрый день'}),
    chat: async () => 'Good afternoon',
    replaceSelectedText: async () => assert.fail('Only explicit editable wheel actions may paste'),
    showResult: async () => { shown++; },
    copyResult: async text => { copied.push(text); },
  });
  assert.equal((await service.direct({mode:'translate',lang:'en',presentation:'popup'})).shown,true);
  editable = false;
  assert.equal((await service.direct({mode:'translate',lang:'en',presentation:'clipboard'})).copied,true);
  assert.equal(shown,1);
  assert.deepEqual(copied,['Good afternoon']);
});

test('missing geometry never paints a glitch at the wheel cursor', async () => {
  const effects = [];
  const service = fixture({
    selectionBounds: async () => ({ editable:true }),
    grabSelection: async () => ({ok:true,text:'Добрый день'}),
    chat: async () => 'Good afternoon',
    replaceSelectedText: async () => ({ok:true}),
    onReplace: bounds => effects.push(bounds),
  });
  assert.equal((await service.direct({mode:'translate',lang:'en',selectionAnchor:{x:140,y:90}})).changed,true);
  assert.deepEqual(effects, []);
});

test('translation uses saved selection geometry instead of the wheel cursor', async () => {
  const effects = [];
  const geometry = { x: 220, y: 170, bottom: 190, width: 130 };
  const service = fixture({
    selectionBounds: async () => ({ editable:true }),
    grabSelection: async () => ({ok:true,text:'Добрый день'}),
    chat: async () => 'Good afternoon',
    replaceSelectedText: async () => ({ok:true}),
    onReplace: bounds => effects.push(bounds),
  });
  await service.direct({ mode:'translate', lang:'en', selectionAnchor:{x:700,y:500}, selectionGeometry:geometry });
  assert.deepEqual(effects,[geometry]);
});

test('wheel layout converts both ways with one replacement effect and no model', async () => {
  for (const [text,expected] of [['Ghbdtn','Привет'],['Руддщ','Hello']]) {
    const calls = [], effects = [];
    const service = fixture({
      selectionBounds: async () => ({editable:true,text,x:10,y:22,bottom:40,width:90}),
      chat: async () => assert.fail('Unexpected inference'),
      replaceSelectedText: async (...args) => { calls.push(args); return {ok:true}; },
      onReplace: bounds => effects.push(bounds),
    });
    const result = await service.direct({mode:'layout',sourceWindow:42,selectedText:text,sourceControlId:'field'});
    assert.equal(result.changed,true);
    assert.deepEqual(calls,[[expected,{hwnd:42,controlId:'field',sourceText:text}]]);
    assert.equal(effects.length,1);
  }
});

test('reply replaces only the verified selection with the original effect and never opens a popup', async () => {
  const effects = [], calls = [];
  const service = fixture({
    selectionBounds: async () => ({editable:true, text:'Как дела?', x:12, y:30, bottom:52, width:90}),
    chat: async () => 'Всё хорошо!',
    replaceSelectedText: async (...args) => { calls.push(args); return {ok:true}; },
    onReplace: bounds => effects.push(bounds),
    showResult: async () => assert.fail('unexpected window'),
  });
  assert.equal((await service.direct({mode:'reply', presentation:'editor'})).changed,true);
  assert.deepEqual(calls,[['Всё хорошо!', {hwnd:42,controlId:'field',sourceText:'Как дела?'}]]);
  assert.equal(effects.length,1);
  assert.equal(effects[0].x,12);
});

test('unchanged and read-only edits stay out of the translation window', async () => {
  const copies = [];
  let result = 'Привет!';
  const service = fixture({
    selectionBounds: async () => ({editable:false, text:'Привет!'}),
    chat: async () => result,
    copyResult: text => copies.push(text),
    showResult: async () => assert.fail('unexpected window'),
  });
  assert.equal((await service.direct({mode:'improve',presentation:'editor'})).changed,false);
  assert.deepEqual(copies,[]);
  result = 'Здравствуйте!';
  assert.equal((await service.direct({mode:'improve',presentation:'editor'})).copied,true);
  assert.deepEqual(copies,[result]);
});

test('a copied selection requires revalidation and a rejected paste copies the result without the replacement effect', async () => {
  const events = [];
  const service = fixture({
    selectionBounds: async () => ({editable:true, editField:true, x:10, y:30, bottom:50, width:90}),
    grabSelection: async () => ({ok:true, text:'Как дела?'}),
    chat: async () => 'Хорошо!',
    replaceSelectedText: async (_, target) => { events.push(target); return {ok:false}; },
    showResult: () => events.push('popup'),
    copyResult: () => events.push('clipboard'),
    onReplace: () => events.push('effect'),
  });
  assert.equal((await service.direct({mode:'reply'})).copied,true);
  assert.deepEqual(events,[{hwnd:42,controlId:'field',sourceText:'Как дела?',verifyCopy:true},'clipboard']);
});

test('wheel uses the text captured before taking focus and never overwrites a different selection or field', async () => {
  for (const [controlId, text] of [['field', 'Другой вопрос?'], ['another-field', 'Как дела?']]) {
    const copies = [];
    const service = fixture({
      selectionBounds: async () => ({ editable:true, controlId, text }),
      chat: async (_, __, { messages }) => {
        assert.match(messages.at(-1).content, /Как дела\?/);
        assert.doesNotMatch(messages.at(-1).content, /Другой вопрос/);
        return 'Хорошо!';
      },
      copyResult: async text => { copies.push(text); },
      replaceSelectedText: async () => assert.fail('would overwrite the wrong selection'),
    });
    const result = await service.direct({mode:'reply',sourceWindow:42,sourceControlId:'field',selectedText:'Как дела?'});
    assert.equal(result.copied,true);
    assert.deepEqual(copies,['Хорошо!']);
  }
});

test('losing focus during editing copies the result, and a denied clipboard write reports failure', async () => {
  for (const copied of [true, false]) {
    let active = 42;
    const service = fixture({
      foreground: async () => active,
      selectionBounds: async () => ({editable:true,text:'Как дела?'}),
      chat: async () => { active = 43; return 'Хорошо!'; },
      copyResult: async () => copied,
      replaceSelectedText: async () => assert.fail('source is no longer focused'),
    });
    assert.deepEqual(await service.direct({mode:'reply',sourceWindow:42}), copied
      ? {ok:true,changed:false,copied:true,text:'Хорошо!'}
      : {ok:false,error:'clipboard',text:'Хорошо!'});
  }
});

test('automatic layout only edits a completed word in the same editable field', async () => {
  let enabled = true;
  const field = {editable:true, hwnd:42, stamp:123, text:'ghbdtn '};
  const edits = [];
  const service = fixture({
    selectionBounds: async () => ({...field}),
    replaceSelectedText: async (text, target) => { edits.push([text, target]); return {ok:true}; },
    chat: async () => assert.fail('Unexpected model request'),
  });
  const run = () => service.correctTyping(() => enabled);
  assert.equal(await run(), true);
  assert.equal(edits[0][0], 'привет ');
  assert.equal(edits[0][1].inputStamp, 123);
  assert.equal(edits[0][1].precedingWord, true);
  field.text = 'руддщ ';
  assert.equal(await run(), true);
  assert.equal(edits[1][0], 'hello ');
  for (const text of ['hello ', 'привет ', 'ghbdtn', 'ghbdtn  ', 'a1b2c3 ', 'ghbdtn.ru ']) {
    field.text = text;
    assert.equal(await run(), false);
  }
  field.text = 'ghbdtn ';
  field.password = true;
  assert.equal(await run(), false);
  field.password = false;
  enabled = false;
  assert.equal(await run(), false);
  assert.equal(edits.length, 2);
});
