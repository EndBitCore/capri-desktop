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
process.env.LOCALAPPDATA = path.join(temp, 'Local');
process.env.APPDATA = path.join(temp, 'Roaming');
process.env.CAPRI_PORTABLE = path.join(temp, 'CapriData');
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

test('developer dance switch persists and controls automatic music playback', () => {
  const overlay = read('src/renderer/js/app.js');
  assert.match(renderer, /set\('danceEnabled'\)/);
  assert.match(main, /danceEnabled: cfg.danceEnabled === true/);
  assert.match(overlay, /capri.setDanceEnabled\(config.danceEnabled === true\)/);
  assert.match(overlay, /capri.setDanceEnabled\(cfg.danceEnabled === true\)/);
  assert.match(overlay, /pc.enabled \|\| capri.danceEnabled/);
  assert.doesNotMatch(renderer, /dancePreview/);
});

test('old search settings are discarded and the quiet migration runs only once', () => {
  const previous = { ...config.load() };
  try {
    config.save({ gameQuietV1: false, searchProvider: 'searxng', searchFallback: 'none', searxngUrl: 'http://localhost:8080', ambientChatter: 'normal', commentary: 'always', brainSpeed: 'fast' });
    const migrated = config.load(true);
    for (const key of ['searchProvider', 'searchFallback', 'searxngUrl']) assert.equal(key in migrated, false);
    assert.equal(migrated.ambientChatter, 'off');
    assert.equal(migrated.commentary, 'off');
    assert.equal(migrated.brainSpeed, 'saver');
    config.save({ ambientChatter: 'rare' });
    assert.equal(config.load(true).ambientChatter, 'rare');
    assert.equal(acceptsSetting('ambientChatter', 'normal'), false);
    assert.equal(acceptsSetting('searchProvider', 'searxng'), false);
  } finally {
    config.save(previous);
  }
});

test('dialogue styles migrate old saves and personality is retired', () => {
  const previous = { ...config.load() };
  const oldStyles = {
    neutral: 'neutral', capri: 'capri', sweet: 'sweet', strict: 'strict', sarcastic: 'sarcastic', none: 'sarcastic',
    calm: 'neutral', business: 'strict', caring: 'sweet', romantic: 'sweet', yandere: 'sweet',
    witty: 'capri', lively: 'capri', tsundere: 'capri', hypocrisy: 'capri',
  };
  try {
    for (const [oldStyle, expected] of Object.entries(oldStyles)) {
      fs.writeFileSync(config.file(), JSON.stringify({ dialogStyle: oldStyle, personality: 'caring' }));
      const migrated = config.load(true);
      assert.equal(migrated.dialogStyle, expected, oldStyle);
      assert.equal(Object.hasOwn(migrated, 'personality'), false);
    }
    for (const [personality, expected] of Object.entries({ capri: 'capri', calm: 'neutral', caring: 'sweet', witty: 'capri', custom: 'capri' })) {
      fs.writeFileSync(config.file(), JSON.stringify({ personality }));
      assert.equal(config.load(true).dialogStyle, expected, personality);
    }
    fs.writeFileSync(config.file(), JSON.stringify({ personality: 'caring', dialogStyle: 'neutral' }));
    assert.equal(config.load(true).dialogStyle, 'neutral', 'an explicit saved style beats the old personality property');
    fs.writeFileSync(config.file(), JSON.stringify({}));
    assert.equal(config.load(true).dialogStyle, 'capri', 'a new config defaults to Capri style');
    config.save({ dialogStyle: 'business', personality: 'caring' });
    assert.equal(config.load().dialogStyle, 'strict');
    assert.equal(Object.hasOwn(config.load(), 'personality'), false);
    assert.deepEqual(settingRules().dialogStyle, ['capri', 'sweet', 'neutral', 'strict', 'sarcastic']);
    for (const style of settingRules().dialogStyle) assert.equal(acceptsSetting('dialogStyle', style), true);
    for (const style of ['romantic', 'business', 'lively', 'calm', 'witty', 'caring', 'tsundere', 'yandere', 'hypocrisy']) assert.equal(acceptsSetting('dialogStyle', style), false, style);
    assert.equal(acceptsSetting('personality', 'capri'), false);
  } finally {
    config.save(previous);
  }
});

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
  assert.equal(acceptsSetting('voiceVol', 150), false);
  assert.equal(acceptsSetting('voiceOn', true), false);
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
  assert.equal(autoConfirm({ pcControl: false }, { kind: 'command', text: 'Get-Date' }, () => true), false);
});
