'use strict';
// Every file on the PC by name, like Everything: found by words of the name, programs first
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-all-'));
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => data } };
  return load.call(this, req, ...rest);
};
const all = require('../src/main/everything');
Module._load = load;

test('idle release preserves shown paths and reloads the disk index on the next search', async t => {
  const file = path.join(data, 'allfiles.txt');
  const first = path.join(data, 'Отчёт-один.txt');
  const next = path.join(data, 'Отчёт-два.txt');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    fs.writeFileSync(file, first + '\n');
    assert.equal((await all.search('отчет'))[0]?.path, first);
    t.mock.timers.tick(4 * 60_000);
    assert.equal((await all.search('отчет'))[0]?.path, first);
    fs.appendFileSync(file, next + '\n');
    t.mock.timers.tick(2 * 60_000);
    assert.equal((await all.search('отчет')).length, 1, 'a search extends the idle deadline');
    t.mock.timers.tick(6 * 60_000);
    assert.equal(all.gave(first), true);
    assert.equal(all.status().count, 1);
    assert.deepEqual((await all.search('отчет')).map(h => h.path), [next, first], 'shorter match first');
  } finally {
    all.stop();
    fs.unlinkSync(file);
  }
});

test('saved listings preserve UTF-8 at block boundaries, line endings and original casing', async () => {
  const file = path.join(data, 'allfiles.txt');
  const line = 'C:/demo/noise-0000.bin\r\n';
  const start = 'D:/';
  const size = 1024 ** 2 - 1 - start.length;
  const prefix = line.repeat(Math.floor(size / line.length));
  const target = start + 'a'.repeat(size % line.length) + 'Ёжик-🎵.txt';
  try {
    fs.writeFileSync(file, prefix + target + '\r\n\r\nFile Not Found\r\nD:/Final.TxT');
    assert.equal((await all.search('ежик'))[0]?.path, target);
    assert.equal((await all.search('final'))[0]?.path, 'D:/Final.TxT');
    assert.equal(all.status().count, Math.floor(size / line.length) + 2);
    all.stop();
    assert.equal((await all.search('ёжик'))[0]?.path, target);
  } finally {
    all.stop();
    fs.unlinkSync(file);
  }
});

test('every file by name: programs, deep folders, any language', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-drive-'));
  const put = (p) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), ''); };
  put('Program Files/Discord/Discord.exe');
  put('Program Files/Discord/resources/discord_update.dll');
  put('Games/Steam/steamapps/common/Хорошая Игра/Game.exe');
  put('Users/me/Documents/Отчёт квартал.DOCX');
  all.begin({ roots: [root] });
  try {
  assert.equal(all.status().count, 0, 'begin only remembers roots; startup does not enumerate them');
  assert.equal(all.status().building, false);
  const firstSearch = await all.search('discord');
  assert.equal(firstSearch[0]?.name, 'Discord.exe', 'the first actual search builds and returns useful results');
  assert.equal(all.status().count, 4);
  const names = async (q, o) => (await all.search(q, o)).map((h) => h.name);
  assert.deepEqual((await names('discord'))[0], 'Discord.exe');
  assert.deepEqual(await names('отчёт docx'), ['Отчёт квартал.DOCX']);
  assert.deepEqual(await names('game', { exts: ['exe'] }), ['Game.exe']);
  assert.deepEqual(await names(`игра${path.sep}`), ['Game.exe']); // a "\": the path counts
  assert.deepEqual(await names('nothing-like-it'), []);
  // folders by their name ("найди папку steam"), each once, even with many files inside
  const dirs = await all.search('steamapps', { dirs: true });
  assert.deepEqual(dirs.map((h) => [h.name, h.dir]), [['steamapps', true]]);
  assert.deepEqual((await all.search('хорошая', { dirs: true })).map((h) => h.name), ['Хорошая Игра']);
  assert.ok(all.gave(path.join(root, 'Program Files/Discord/Discord.exe')));
  assert.ok(fs.existsSync(path.join(data, 'allfiles.txt')));
  const interrupted = all.search('discord');
  all.stop();
  assert.deepEqual(await interrupted, [], 'stop releases and cancels an in-flight lazy search');
  assert.deepEqual(all.status(), { count: 0, builtAt: 0, building: false });
  assert.equal((await all.search('discord'))[0]?.name, 'Discord.exe', 'a later search can reload the saved list after stop');
  } finally {
    all.stop();
  }
});
