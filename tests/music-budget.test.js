'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('disabled music observation makes no PowerShell requests and slow polls never overlap', async () => {
  const original = { load: Module._load, setInterval, setTimeout, clearInterval, clearTimeout };
  let poll;
  let enabled = false;
  let calls = 0;
  let finish;
  let notifications = 0;
  let music;
  try {
    Module._load = function (request, ...rest) {
      if (request === './apps') return { powershell: () => { calls++; return new Promise(resolve => { finish = resolve; }); } };
      return original.load.call(this, request, ...rest);
    };
    global.setInterval = fn => { poll = fn; return { unref() {} }; };
    global.setTimeout = () => ({ unref() {} });
    global.clearInterval = global.clearTimeout = () => {};
    delete require.cache[require.resolve('../src/main/music')];
    music = require('../src/main/music');
    music.watch(() => notifications++, () => enabled);
    if (process.platform !== 'win32') return;
    await poll();
    assert.equal(calls, 0);
    enabled = true;
    const first = poll();
    await poll();
    assert.equal(calls, 1);
    enabled = false;
    finish('[]');
    await first;
    assert.equal(notifications, 0);
    enabled = true;
    const next = poll();
    finish('[]');
    await next;
    assert.equal(calls, 2);
    assert.equal(notifications, 1);
  } finally {
    music?.stop();
    Module._load = original.load;
    global.setInterval = original.setInterval;
    global.setTimeout = original.setTimeout;
    global.clearInterval = original.clearInterval;
    global.clearTimeout = original.clearTimeout;
    delete require.cache[require.resolve('../src/main/music')];
  }
});
