'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const Module = require('node:module');
const { settingRules, acceptsSetting } = require('../src/main/settings-contract');
const { autoConfirm } = require('../src/main/confirmation-policy');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-settings-audit-'));
const load = Module._load;
Module._load = function (request, ...args) {
  return request === 'electron' ? { app: { getPath: () => temp } } : load.call(this, request, ...args);
};
const config = require('../src/main/config');
Module._load = load;
test.after(() => fs.rmSync(temp, { recursive: true, force: true }));
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const main = read('src/main/main.js');
const renderer = read('src/renderer/js/mainframe.js');
function declaration(source, name) {
  const start = source.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

test('every literal settings control and slider has a backend contract', () => {
  const keys = new Set();
  for (const match of renderer.matchAll(/\bset\('([A-Za-z]\w*)'\)/g)) keys.add(match[1]);
  for (const match of renderer.matchAll(/act\('set',\s*\{\s*key:\s*'([A-Za-z]\w*)'/g)) keys.add(match[1]);
  for (const match of renderer.matchAll(/slider\([^\n]*,\s*'(\w+)'\s*[,)]/g)) keys.add(match[1]);
  assert.ok(keys.size >= 40);
  const rules = settingRules();
  for (const key of keys) assert.ok(Object.hasOwn(rules, key), `No backend binding for ${key}`);
  assert.equal(acceptsSetting('__proto__', true), false);
  for (const key of ['liveMode', 'voiceFast', 'hearPc']) assert.equal(acceptsSetting(key, true), false, `Retired switch ${key} must not pretend to work`);
});

test('all settings accepted by the UI backend survive saving and a fresh load', () => {
  for (const [key, rule] of Object.entries(settingRules())) {
    const candidates = Array.isArray(rule) ? rule : rule === 'bool' ? [false, true]
      : rule === 'wakeWords' ? [[], ['астра', 'эй помощник']]
      : ['pct', 'loud'].includes(rule) ? [0, 100] : ['', 'A saved setting'];
    for (const value of candidates) {
      assert.ok(acceptsSetting(key, value), `${key}=${value}`);
      config.save({ [key]: value });
      assert.deepEqual(config.load(true)[key], value, `Saved ${key} was overridden at restart`);
    }
  }
  assert.equal(acceptsSetting('micBoost', 400), true);
  assert.equal(acceptsSetting('micBoost', 401), false);
  assert.equal(acceptsSetting('voiceVol', 150), true);
  assert.equal(acceptsSetting('voiceVol', 151), false);
  assert.equal(acceptsSetting('role', 'x'.repeat(4001)), false);
});

test('saved provider and disabled access are never reset by old migrations', () => {
  fs.writeFileSync(config.file(), JSON.stringify({ provider: 'deepseek', chatModel: 'chosen-model', fullAccess: false, adultMode: false }));
  const saved = config.load(true);
  assert.equal(saved.provider, 'deepseek'); assert.equal(saved.chatModel, 'chosen-model');
  assert.equal(saved.fullAccess, false); assert.equal(saved.adultMode, false);
});

test('a failed disk save reports failure and rolls back the in-memory setting', () => {
  config.save({ userName: 'Before' });
  const rename = fs.renameSync;
  fs.renameSync = () => { throw Error('Simulated disk failure'); };
  try { assert.throws(() => config.save({ userName: 'After' }), /Could not save settings/); }
  finally { fs.renameSync = rename; }
  assert.equal(config.load().userName, 'Before');
  assert.equal(config.load(true).userName, 'Before');
});

test('role and character are validated and saved together in the actual backend action', async () => {
  const patches = [];
  const ctx = vm.createContext({ require: name => name === './settings-contract' ? { acceptsSetting } : require(name),
    updateConfig: patch => { patches.push(patch); return patch; } });
  vm.runInContext(declaration(main, 'mainframeAct'), ctx);
  await ctx.mainframeAct('saveRole', { role: '  You are Mira.  ', character: '  Speak formally.  ' });
  assert.equal(patches.length, 1);
  assert.equal(patches[0].role, 'You are Mira.'); assert.equal(patches[0].character, 'Speak formally.');
  await assert.rejects(ctx.mainframeAct('saveRole', { role: 'New role', character: 'x'.repeat(4001) }), /Invalid role/);
  assert.equal(patches.length, 1);
});

test('failed role saving keeps unsaved edits and never displays a false success', async () => {
  const inputs = { role: { value: 'Role text', dataset: { dirty: '1' } }, character: { value: 'Character text', dataset: { dirty: '1' } } };
  let saved = false;
  const ctx = vm.createContext({ $: key => inputs[key], DEFAULT_ROLE: 'Default role', DEFAULT_CHARACTER: 'Default character',
    act: async () => ({ ok: false }), render: () => {}, status: () => { saved = true; }, t: { roleSaved: 'Saved' } });
  vm.runInContext(declaration(renderer, 'saveRole'), ctx);
  await ctx.saveRole();
  assert.equal(saved, false); assert.equal(inputs.role.dataset.dirty, '1'); assert.equal(inputs.character.dataset.dirty, '1');
});

test('fewer confirmations applies to routine work without overriding risky confirmations', () => {
  for (const kind of ['close', 'edit', 'overwrite']) {
    assert.equal(autoConfirm({ fullAccess: true }, { kind }), true);
    assert.equal(autoConfirm({ fullAccess: false }, { kind }), false);
    assert.equal(autoConfirm({ fullAccess: true, pcControl: false }, { kind }), false);
  }
  for (const kind of ['delete', 'erase', 'empty_bin', 'install', 'uninstall', 'command', 'admin', 'power', 'open', 'fix']) {
    assert.equal(autoConfirm({ fullAccess: true }, { kind }), false, kind);
  }
  assert.equal(autoConfirm({}, { kind: 'command', text: 'Get-Date' }, text => text === 'Get-Date'), true);
});
