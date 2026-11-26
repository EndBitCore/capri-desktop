'use strict';
// (v82) the second check (when it runs, what it streams, what a failed one costs) and Windows' errors (winerrors.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewAnswer, worthReview, withoutThinking } = require('../src/main/answer-review');
const winerrors = require('../src/main/winerrors');

test('a few plain words are not worth a second pass; facts, code, numbers and tool results are', () => {
  assert.equal(worthReview('Привет! Рада тебя видеть.'), false);
  assert.equal(worthReview(''), false);
  assert.equal(worthReview('[[feel: joy]] Ага, поняла.'), false);
  assert.equal(worthReview('Это будет 42.'), true);
  assert.equal(worthReview('Готово.', [{ tool: 'delete', result: { ok: true } }]), true);
  assert.equal(worthReview('Небо голубое из-за рассеяния света в атмосфере, а закат красный потому, что свет идёт через более толстый слой воздуха.'), true);
});

test('the checked answer comes out in pieces, without the model\'s thinking block', async () => {
  const got = [];
  const text = await reviewAnswer({
    draft: 'черновик', messages: [{ role: 'user', content: 'вопрос' }], onDelta: (p) => got.push(p),
    ask: async (_prompt, _signal, onPiece) => { for (const p of ['<thi', 'nk>планирую</th', 'ink>Гот', 'овый ', 'ответ.']) onPiece(p); return '<think>планирую</think>Готовый ответ.'; },
  });
  assert.equal(text, 'Готовый ответ.');
  assert.equal(got.join(''), 'Готовый ответ.');
  const plain = [];
  const pass = withoutThinking((p) => plain.push(p));
  for (const p of ['При', 'вет <b>']) pass(p);
  assert.equal(plain.join(''), 'Привет <b>');
});

test('in plain talk a failed check sends the draft; with tools behind it, nothing unchecked goes out', async () => {
  const notes = [];
  const text = await reviewAnswer({ draft: 'Как есть.', messages: [], strict: false, onNote: (n) => notes.push(n), ask: async () => { throw new Error('timeout'); } });
  assert.equal(text, 'Как есть.');
  assert.match(notes.join('\n'), /отвечаю как есть/);
  await assert.rejects(reviewAnswer({ draft: 'Всё удалено!', messages: [], strict: true, ask: async () => '' }), /проверить ответ/);
});

test('Windows events: a crash and a hang are news, her own helpers are not, a blue screen comes first', async () => {
  assert.equal(winerrors.describe({ log: 'app', id: 1000, rec: 5, app: 'WerFault.exe' }), null);
  assert.equal(winerrors.describe({ log: 'app', id: 1000, rec: 5, app: 'llama-server.exe' }), null);
  const crash = winerrors.describe({ log: 'app', id: 1000, rec: 7, app: 'Game.exe', module: 'd3d11.dll', code: 'c0000005' });
  assert.deepEqual([crash.kind, crash.app, crash.detail], ['crash', 'Game', 'd3d11.dll, c0000005']);
  assert.equal(winerrors.describe({ log: 'app', id: 1002, rec: 8, app: 'chrome.exe' }).kind, 'hang');
  assert.equal(winerrors.describe({ log: 'sys', id: 1001, rec: 9, app: 'Microsoft-Windows-WER-SystemErrorReporting', code: '0x0000009f' }).kind, 'bsod');
  assert.equal(winerrors.describe({ log: 'sys', id: 41, rec: 10, app: 'Microsoft-Windows-Kernel-Power' }).kind, 'power');

  const told = [];
  const events = [
    { log: 'app', id: 1000, rec: 7, app: 'Game.exe', module: 'd3d11.dll', code: 'c0000005' },
    { log: 'sys', id: 1001, rec: 9, app: 'Microsoft-Windows-WER-SystemErrorReporting', code: '0x9f' },
  ];
  let on = true;
  const watch = winerrors.start({ ps: async () => JSON.stringify(events), onError: (e) => told.push(e), enabled: () => on, every: 1e9 });
  try {
    assert.equal((await watch.look()).length, 2);
    assert.deepEqual(told.map((e) => [e.kind, e.more]), [['bsod', 1]]);
    assert.equal((await watch.look()).length, 0); // the same events again: nothing new
    on = false;
    events.push({ log: 'app', id: 1002, rec: 11, app: 'notepad.exe' });
    assert.equal((await watch.look()).length, 0); // turned off: not even asked
    assert.equal(told.length, 1);
  } finally { watch.stop(); }
});

test('one Windows event alone (PowerShell gives an object, not a list) and junk are both taken', async () => {
  const told = [];
  let out = JSON.stringify({ log: 'app', id: 1000, rec: 1, app: 'app.exe', module: '', code: '' });
  const watch = winerrors.start({ ps: async () => out, onError: (e) => told.push(e), every: 1e9 });
  try {
    assert.equal((await watch.look()).length, 1);
    out = 'not json';
    assert.equal((await watch.look()).length, 0);
    assert.equal(told[0].app, 'app');
  } finally { watch.stop(); }
});
