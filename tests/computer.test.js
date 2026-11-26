'use strict';
// Her hands on the PC (computer.js): what can be checked without Windows
const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const os = require('node:os');

const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { app: { getPath: () => os.tmpdir(), isPackaged: false }, screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 }) }, nativeImage: {}, safeStorage: { isEncryptionAvailable: () => false }, clipboard: {}, shell: {} };
  return load.call(this, request, ...rest);
};
const c = require('../src/main/computer');

test('her reply, in whatever clothes the model put it', () => {
  assert.deepEqual(c.parseReply('{"say":"ok","actions":[{"do":"click","id":3}],"done":false}').actions, [{ do: 'click', id: 3 }]);
  const wrapped = c.parseReply('Sure!\n```json\n{"actions":[{"do":"type","text":"hi"},],"done":false}\n```');
  assert.equal(wrapped.actions[0].text, 'hi');
  assert.equal(c.parseReply('{"done":true,"say":"Готово"}').done, true);
  assert.equal(c.parseReply('no json here'), null);
});

test('the control called that is found by name, and only when it is clear', () => {
  const items = [
    { id: 1, kind: 'Button', name: 'Сохранить', x: 10, y: 10 },
    { id: 2, kind: 'Button', name: 'Отмена', x: 90, y: 10 },
    { id: 3, kind: 'text', name: 'Сохранить как', x: 400, y: 300 },
  ];
  assert.equal(c.match(items, 'кнопка «Сохранить»').id, 1);
  assert.equal(c.match(items, 'the Cancel button'), null); // not on this screen (Russian label): the picture decides
  assert.equal(c.match(items, 'отмена').id, 2);
  const twins = [{ id: 1, kind: 'Button', name: 'Save', x: 10, y: 10 }, { id: 2, kind: 'Button', name: 'Save', x: 600, y: 500 }];
  assert.equal(c.match(twins, 'save'), null); // two of them: not clear
});

test('keys for games', () => {
  assert.deepEqual(c.codesOf('w'), [0x57]);
  assert.deepEqual(c.codesOf('ctrl+w'), [0x11, 0x57]);
  assert.deepEqual(c.codesOf('jump'), [0x20]);
  assert.equal(c.codesOf('nonsense'), null);
});

test('off the Windows: she does nothing and says so', async () => {
  if (process.platform === 'win32') return;
  const r = await c.operate({ task: 'x' }, {});
  assert.equal(r.ok, false);
});
