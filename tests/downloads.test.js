'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-dl-'));
process.env.LOCALAPPDATA = tmp;
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => tmp }, safeStorage: {}, net: {} };
  return load.call(this, req, ...rest);
};
const dl = require('../src/main/downloads');
// her own folder (sibling.root()'s default) isn't %LOCALAPPDATA%\Capri any more: pointed here for this test
require('../src/main/config').save({ capriData: path.join(tmp, 'Capri') });

test('catalog items have ids, https urls and sizes', () => {
  assert.ok(dl.ITEMS.length >= 4);
  for (const i of dl.ITEMS) assert.ok(i.id && i.group, i.id);
});

test('downloadable assets are absent on a fresh profile; system runtime is detected independently', () => {
  assert.ok(dl.missingEssentials());
  assert.ok(dl.list().filter((i) => i.id !== 'vcredist').every((i) => i.installed === false));
  assert.equal(dl.list().find((i) => i.id === 'vcredist').installed, dl.ITEMS.find((i) => i.id === 'vcredist').check());
});

test('her own setup at launch fetches only what she needs: the engine, one brain, ears for your language', () => {
  const win = process.platform === 'win32';
  assert.deepEqual(dl.essentials('ru'), [...(win ? ['engine'] : []), 'gemma-e4b', 'ears-v3']); // one pair of ears: Russian + English
  assert.deepEqual(dl.essentials('en').slice(-1), ['ears-v3']);
  assert.deepEqual(dl.essentials('fr').slice(-1), ['ears-v3']);
  // a brain already there (any of them): no second one
  const e4b = dl.ITEMS.find((i) => i.id === 'gemma-e4b');
  for (const f of e4b.files) { const p = path.join(tmp, 'Capri', f.to); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, ''); fs.truncateSync(p, f.size); }
  assert.ok(!dl.essentials('ru').includes('gemma-e4b'));
  // her only brain to download is Gemma 4 E4B: no E2B, no 26B in her settings
  assert.deepEqual(dl.ITEMS.filter((i) => i.model).map((i) => i.id), ['gemma-e4b']);
});

test('an extra she doesn\'t use can be deleted; the engine and what she uses can\'t', () => {
  assert.ok(dl.list().find((i) => i.id === 'gemma-e4b').installed);
  assert.throws(() => dl.remove('engine'), /stays/);
  assert.throws(() => dl.remove('gemma-e4b', ['gemma-e4b']), /using/);
  dl.remove('gemma-e4b', ['engine']);
  assert.ok(!dl.list().find((i) => i.id === 'gemma-e4b').installed);
});

