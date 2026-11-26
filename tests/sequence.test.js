'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const seq = require('../src/main/sequence');

test('what is several things and what is one', () => {
  assert.deepEqual(seq.split('1. открой блокнот\n2. напечатай привет\n3) сохрани на рабочий стол'), ['открой блокнот', 'напечатай привет', 'сохрани на рабочий стол']);
  assert.deepEqual(seq.split('- закрой хром\n- очисти корзину'), ['закрой хром', 'очисти корзину']);
  assert.deepEqual(seq.split('сначала открой блокнот, потом напечатай привет, затем сохрани'), ['открой блокнот', 'напечатай привет', 'сохрани']);
  assert.deepEqual(seq.split('Открой блокнот, напечатай привет и сохрани файл'), ['Открой блокнот', 'напечатай привет', 'сохрани файл']);
  assert.deepEqual(seq.split('open notepad and then type hello'), ['open notepad', 'type hello']);
  // one thing, a question, small talk: not a sequence
  assert.equal(seq.split('открой блокнот'), null);
  assert.equal(seq.split('привет, как дела, что нового у тебя'), null);
  assert.equal(seq.split('найди мне сколько стоит хлеб и молоко'), null);
  assert.equal(seq.split('ок'), null);
});

test('her note about the PC is not part of the request', () => {
  const t = 'открой блокнот, потом напечатай привет\n\n(Note for you: battery 80%, 1. a, 2. b)';
  assert.deepEqual(seq.split(t), ['открой блокнот', 'напечатай привет']);
});

test('the steps run in order, each with what was done before, and a step with no tool call is asked again', async () => {
  const seen = [];
  const out = [];
  const messages = [{ role: 'system', content: 's' }, { role: 'user', content: '1. открой блокнот\n2. напечатай привет\n3. сохрани' }];
  const text = await seq.runAll({
    messages, steps: ['открой блокнот', 'напечатай привет', 'сохрани'], onDelta: (p) => out.push(p), pause: 0, wait: async () => {},
    run: async (msgs, { onPiece, onCall, onResult }) => {
      const prompt = msgs.at(-1).content;
      seen.push(prompt);
      if (/step 2 of 3/.test(prompt) && !/called no tool/.test(prompt)) { onPiece('сейчас'); return 'сейчас'; } // talks, no tool
      if (/step 3 of 3/.test(prompt)) { onCall(); onResult({ ok: false }); onPiece('не смогла'); return 'не смогла'; }
      onCall(); onResult({ ok: true }); onPiece('готово'); return 'готово';
    },
  });
  assert.equal(seen.length, 4); // step 2 twice
  assert.match(seen[0], /Do ONLY step 1 of 3/);
  assert.match(seen[1], /Already done:\n1\. открой блокнот → готово/);
  assert.match(seen[2], /called no tool last time/);
  assert.match(seen[3], /2\. напечатай привет → готово/);
  assert.match(text, /1\/3 · готово/);
  assert.match(text, /2\/3 · сейчас ↻ готово/);
  assert.match(text, /3\/3 · не смогла \(не вышло\)/);
});

test('v46: a program opened and what is done in it is one job; separate things stay separate', () => {
  assert.deepEqual(seq.group(seq.split('Открой блокнот, напечатай привет и сохрани файл')), ['Открой блокнот → напечатай привет → сохрани файл']);
  assert.deepEqual(seq.group(seq.split('1. открой paint\n2. нарисуй домик\n3. сохрани')), ['открой paint → нарисуй домик → сохрани']);
  assert.deepEqual(seq.group(['закрой хром', 'очисти корзину']), ['закрой хром', 'очисти корзину']);
  assert.deepEqual(seq.group(['открой блокнот', 'напечатай привет', 'открой калькулятор', 'посчитай 2+2']), ['открой блокнот → напечатай привет', 'открой калькулятор', 'посчитай 2+2']);
});
