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
