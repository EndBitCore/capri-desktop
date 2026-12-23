'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const mediaKeys = [];
const music = { now: async () => null };
const browser = {};
let runPowerShell = async (script) => { mediaKeys.push(script); return ''; };
const fakeApps = { powershell: (...args) => runPowerShell(...args) };
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { app: {}, shell: {} };
  if (request === './apps') return fakeApps;
  if (request === './music') return music;
  return originalLoad.call(this, request, ...rest);
};
const launch = require('../src/main/launch');
Module._load = originalLoad;

async function withMockMusic(run) {
  const previous = Module._load;
  Module._load = function (request, ...rest) {
    if (request === './music') return music;
    if (request === './browser') return browser;
    return previous.call(this, request, ...rest);
  };
  try { return await run(); }
  finally { Module._load = previous; }
}

test('short playback commands control Capri media without sending system keys', async () => {
  const calls = [];
  const oldSession = browser.mediaSession, oldControl = browser.controlPlayback;
  browser.mediaSession = async () => ({ hasMedia: true, playing: true });
  browser.controlPlayback = async action => { calls.push(action); return true; };
  mediaKeys.length = 0;
  try {
    for (const action of ['next', 'previous', 'pause', 'play']) {
      assert.equal(await withMockMusic(() => launch.media(action)), true);
    }
    assert.deepEqual(calls, ['next', 'previous', 'pause', 'play']);
    assert.equal(mediaKeys.length, 0);
  } finally {
    browser.mediaSession = oldSession;
    browser.controlPlayback = oldControl;
  }
});

test('a playing session is reported without sending a play/pause toggle', async () => {
  mediaKeys.length = 0;
  music.now = async () => ({ playing: true, title: 'Track' });
  assert.deepEqual(await withMockMusic(() => launch.resumeMusic()), { ok: true, alreadyPlaying: true });
  assert.equal(mediaKeys.length, 0);
});

test('a paused session sends exactly one play toggle', async () => {
  mediaKeys.length = 0;
  music.now = async () => ({ playing: false, title: 'Track' });
  const result = await withMockMusic(() => launch.resumeMusic());
  if (process.platform === 'win32') {
    assert.deepEqual(result, { ok: true });
    assert.equal(mediaKeys.length, 1);
    assert.match(mediaKeys[0], /keybd_event\(179,/);
  } else {
    assert.deepEqual(result, { ok: false });
    assert.equal(mediaKeys.length, 0);
  }
});

test('no media session requests a track without toggling playback', async () => {
  mediaKeys.length = 0;
  music.now = async () => null;
  assert.deepEqual(await withMockMusic(() => launch.resumeMusic()), { ok: false, needsMusic: true });
  assert.equal(mediaKeys.length, 0);
});

test('a paused Capri browser player can resume without a Windows media session', async () => {
  mediaKeys.length = 0;
  music.now = async () => null;
  browser.mediaSession = async () => ({ playing: false, canPlay: true });
  browser.controlPlayback = async action => { assert.equal(action, 'play'); return true; };
  try {
    assert.deepEqual(await withMockMusic(() => launch.resumeMusic()), { ok: true });
    assert.equal(mediaKeys.length, 0);
  } finally {
    delete browser.mediaSession;
    delete browser.controlPlayback;
  }
});

test('media key failures return false and unexpected state failures surface', async () => {
  mediaKeys.length = 0;
  music.now = async () => ({ playing: false });
  runPowerShell = async () => { throw new Error('key delivery failed'); };
  assert.deepEqual(await withMockMusic(() => launch.resumeMusic()), { ok: false });

  music.now = async () => { throw new Error('state query failed'); };
  await assert.rejects(withMockMusic(() => launch.resumeMusic()), /state query failed/);
});
