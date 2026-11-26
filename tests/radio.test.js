'use strict';
// "включи блютуз": done at once by the radio tool, no brain needed
const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-radio-'));
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { app: { getPath: () => process.env.LOCALAPPDATA, isPackaged: false }, safeStorage: { isEncryptionAvailable: () => false } };
  return load.call(this, request, ...rest);
};
const llm = require('../src/main/llm');
const tools = [{ type: 'function', function: { name: 'radio', description: 'x', parameters: { type: 'object', properties: {} } } }];

for (const [say, dev, state, line] of [['включи блютуз', 'bluetooth', 'on', /Bluetooth включён/], ['Выключи вайфай', 'wifi', 'off', /Wi-Fi выключен/], ['turn on bluetooth', 'bluetooth', 'on', /Bluetooth on/]]) {
  test(`"${say}" calls radio without asking the brain`, async () => {
    const ran = [];
    const text = await llm.chat('claudeplan', {}, {
      model: 'Claude plan', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: say }], tools,
      runTool: async (name, args) => { ran.push([name, args]); return { ok: true }; },
    }, () => {}, new AbortController().signal);
    assert.deepEqual(ran, [['radio', { device: dev, state }]]);
    assert.match(text, line);
  });
}

const hands = ['use_pc', 'play_game'].map((name) => ({ type: 'function', function: { name, description: 'x', parameters: { type: 'object', properties: {} } } }));
for (const [say, name, args] of [
  ['используй ПК и зайди в Telegram, найди канал Избранное', 'use_pc', { task: 'зайди в Telegram, найди канал Избранное' }],
  ['сделай сама: открой настройки bluetooth', 'use_pc', { task: ': открой настройки bluetooth'.replace(/^: /, '') }],
  ['поиграй в роблокс', 'play_game', { game: 'роблокс' }],
  ['поиграй в майнкрафт и добудь дерево', 'play_game', { game: 'майнкрафт', goal: 'добудь дерево' }],
]) {
  test(`"${say}" takes the controls at once`, async () => {
    const ran = [];
    await llm.chat('claudeplan', {}, {
      model: 'Claude plan', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: say }], tools: hands,
      runTool: async (n, a) => { ran.push([n, a]); return { ok: true, summary: 'ok' }; },
    }, () => {}, new AbortController().signal);
    assert.equal(ran.length, 1);
    assert.equal(ran[0][0], name);
    for (const [k, v] of Object.entries(args)) assert.match(String(ran[0][1][k]), new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  });
}
