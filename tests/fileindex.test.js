'use strict';
// Her index of your files: found by a word of the name, or by the text inside (docx, xlsx, pptx, txt…)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const Module = require('node:module');

let data = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-idx-'));
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => data } };
  return load.call(this, req, ...rest);
};
const idx = require('../src/main/fileindex');
Module._load = load;

// a minimal .zip (deflated), as Word writes them
function zip(entries) {
  const locals = [];
  const central = [];
  let at = 0;
  for (const [name, text] of Object.entries(entries)) {
    const raw = Buffer.from(text);
    const comp = zlib.deflateRawSync(raw);
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    locals.push(local, n, comp);
    central.push(c, n);
    at += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 8); end.writeUInt16LE(Object.keys(entries).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('start shares one lazy index build across repeated searches', async () => {
  const previousData = data;
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-idx-lazy-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-home-lazy-'));
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-other-lazy-'));
  fs.writeFileSync(path.join(home, 'first-query.txt'), 'searchable text');
  fs.writeFileSync(path.join(other, 'second-query.txt'), 'other text');
  const was = os.homedir;
  os.homedir = () => home;
  try {
    const first = idx.start({ roots: [home] });
    const repeated = idx.start({ roots: [other] });
    assert.strictEqual(repeated, first, 'repeated starts reuse the same promise and do not reload or rebuild');
    await first;
    assert.equal(idx.search('first-query')[0]?.name, 'first-query.txt');
    assert.equal(idx.search('second-query').length, 0, 'later folder settings do not start a second scan');
  } finally {
    os.homedir = was;
    data = previousData;
  }
});

test('files are found by name and by the text inside', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-home-'));
  fs.mkdirSync(path.join(home, 'Documents'));
  fs.mkdirSync(path.join(home, 'node_modules'));
  fs.writeFileSync(path.join(home, 'node_modules', 'договор.txt'), 'skip me');
  fs.writeFileSync(path.join(home, 'Documents', 'Отчёт за квартал.docx'), zip({ 'word/document.xml': '<w:document><w:p><w:r><w:t>Договор аренды склада на Ленина</w:t></w:r></w:p></w:document>' }));
  fs.writeFileSync(path.join(home, 'Documents', 'budget.xlsx'), zip({ 'xl/sharedStrings.xml': '<sst><si><t>Зарплата март</t></si></sst>' }));
  fs.writeFileSync(path.join(home, 'notes.txt'), 'пароль от вайфая на холодильнике');
  const was = os.homedir;
  os.homedir = () => home;
  try {
    await idx.build({ roots: [home] });
  } finally {
    os.homedir = was;
  }
  assert.equal(idx.search('отчёт')[0]?.name, 'Отчёт за квартал.docx');
  const byText = idx.search('аренды склада');
  assert.equal(byText[0]?.name, 'Отчёт за квартал.docx');
  assert.equal(byText[0].where, 'text');
  assert.match(byText[0].snippet, /аренды склада/);
  assert.equal(idx.search('зарплата')[0]?.name, 'budget.xlsx');
  assert.equal(idx.search('вайфая')[0]?.name, 'notes.txt');
  assert.equal(idx.search('договор').some((h) => h.path.includes('node_modules')), false);
  assert.ok(idx.search('', { exts: ['docx'] }).length === 1);
  assert.ok(fs.existsSync(path.join(data, 'fileindex.json')));
});
