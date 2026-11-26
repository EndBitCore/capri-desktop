'use strict';
// Her file search: е and ё alike, the text inside a document shown where your words are, and lit up
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-srch-'));
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => data } };
  return load.call(this, req, ...rest);
};
const idx = require('../src/main/fileindex');
const all = require('../src/main/everything');
Module._load = load;

const shown = ({ snippet, marks }) => marks.map(([s, e]) => snippet.slice(s, e));

test('the text around your words, your words marked', () => {
  const text = `${'Вступление. '.repeat(30)}Арендатор обязуется оплатить аренду склада до пятого числа. ${'Прочее. '.repeat(60)}Штраф за просрочку — пять процентов. Конец.`;
  const one = idx.excerpt(text, ['аренду', 'склада'], 'аренду склада');
  assert.match(one.snippet, /^…/);
  assert.ok(one.snippet.includes('оплатить аренду склада до пятого'));
  assert.deepEqual(shown(one), ['аренду склада']); // the phrase lit whole
  // two words far apart: two pieces of the text, each word lit
  const two = idx.excerpt(text, ['арендатор', 'штраф'], 'арендатор штраф');
  assert.ok(two.snippet.includes('Арендатор обязуется') && two.snippet.includes('Штраф за просрочку'));
  assert.ok(two.snippet.includes('…'));
  assert.deepEqual(shown(two).map((w) => w.toLowerCase()), ['арендатор', 'штраф']);
  assert.ok(two.snippet.length < 600);
});

test('е and ё are one letter, in names and in the text', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-yo-'));
  fs.writeFileSync(path.join(home, 'Отчёт за май.txt'), 'Всё учтено: итоговый счёт за электричество.');
  fs.writeFileSync(path.join(home, 'notes.txt'), 'Ещё раз проверить счет за воду.');
  const was = os.homedir;
  os.homedir = () => home;
  try { await idx.build({ roots: [home] }); } finally { os.homedir = was; }
  assert.equal(idx.search('отчет')[0]?.name, 'Отчёт за май.txt');
  const hits = idx.search('счет');
  assert.deepEqual(hits.map((h) => h.name).sort(), ['notes.txt', 'Отчёт за май.txt']);
  for (const h of hits) assert.match(shown(h)[0], /^сч[её]т$/i);
  // the list of every file: the same
  all.begin({ delay: 0, roots: [home] });
  try {
    for (let i = 0; i < 50 && !all.status().count; i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual((await all.search('отчет')).map((h) => h.name), ['Отчёт за май.txt']);
    assert.deepEqual((await all.search('ОТЧЁТ')).map((h) => h.name), ['Отчёт за май.txt']);
  } finally { all.stop(); }
});
