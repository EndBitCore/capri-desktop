'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

test('old speech settings are removed while microphone and sound effects survive', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-no-speech-'));
  process.env.LOCALAPPDATA = dir;
  process.env.APPDATA = dir;
  process.env.CAPRI_PORTABLE = path.join(dir, 'portable');
  const original = Module._load;
  Module._load = function (request, ...args) {
    return request === 'electron' ? { app: { getPath: () => dir } } : original.call(this, request, ...args);
  };
  try {
    const config = require('../src/main/config');
    const { acceptsSetting } = require('../src/main/settings-contract');
    fs.mkdirSync(path.dirname(config.file()), { recursive: true });
    fs.writeFileSync(config.file(), JSON.stringify({
      voiceOn: true, voiceKeys: { fish: 'old' }, voiceVol: 85,
      speakBuiltInPhrases: true, micReplyDelay: 3, bargeIn: 'clear',
      micBoost: 175, sfxVol: 35, listen: 'wake',
    }));
    const settings = config.load(true);
    for (const key of ['voiceOn', 'voiceKeys', 'voiceVol', 'speakBuiltInPhrases', 'micReplyDelay', 'bargeIn']) {
      assert.equal(key in settings, false);
      assert.equal(key in JSON.parse(fs.readFileSync(config.file(), 'utf8')), false);
    }
    assert.equal(settings.micBoost, 175);
    assert.equal(settings.sfxVol, 35);
    assert.equal(settings.listen, 'wake');
    assert.equal(acceptsSetting('voiceOn', true), false);
    assert.equal(acceptsSetting('sfxVol', 35), true);
  } finally {
    Module._load = original;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
