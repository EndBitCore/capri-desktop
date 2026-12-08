'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');

test('a chat requesting another model waits for that model instead of reusing warmup URL', async () => {
  const load = Module._load;
  const originalFetch = global.fetch;
  const fetchStarted = new Promise((resolve) => { global.fetch = async () => { resolve(); await healthGate; return { ok: true }; }; });
  let releaseHealth;
  const healthGate = new Promise((resolve) => { releaseHealth = resolve; });
  const startedModels = [];
  const models = ['model-a', 'model-b'].map((name) => ({ name, file: `${name}.gguf`, size: 1 }));
  const fakeConfig = { load: () => ({ brainModel: 'model-a', brainDevice: 'gpu', brainSpeed: 'fast', brainContext: 8192 }) };
  const fakeSibling = { brain: () => ({ server: 'llama-server.exe', engine: '.', models }) };
  Module._load = function (request, ...rest) {
    if (request === 'node:child_process') return { spawn: (_exe, args) => { startedModels.push(args[args.indexOf('-m') + 1]); return Object.assign(new EventEmitter(), { exitCode: null, kill() { this.exitCode = 0; } }); }, execFile() {} };
    if (request === './config') return fakeConfig;
    if (request === './sibling') return fakeSibling;
    return load.call(this, request, ...rest);
  };

  let brain;
  try {
    delete require.cache[require.resolve('../src/main/brain')];
    brain = require('../src/main/brain');
    const warmup = brain.ensure();
    await fetchStarted;
    let sameModelReady = false;
    const sameModel = brain.ensure('model-a').then((url) => { sameModelReady = true; return url; });
    await new Promise(setImmediate);
    assert.equal(sameModelReady, false, 'a same-model request must wait until /health succeeds');
    const chat = brain.ensure('model-b');
    releaseHealth();
    const [warmUrl, sameUrl, chatUrl] = await Promise.all([warmup, sameModel, chat]);
    assert.equal(sameUrl, warmUrl);
    assert.notEqual(chatUrl, warmUrl);
    assert.deepEqual(startedModels, ['model-a.gguf', 'model-b.gguf']);
    brain.setGameMode(true);
    assert.equal(startedModels.length, 2, 'entering a game must not stop or launch the model');
    assert.equal(brain.running(), true, 'the current answer can finish');
    const gameUrl = await brain.ensure('model-b');
    assert.notEqual(gameUrl, chatUrl, 'the next requested answer picks up the game budget');
    assert.deepEqual(startedModels, ['model-a.gguf', 'model-b.gguf', 'model-b.gguf']);
  } finally {
    brain?.stop();
    global.fetch = originalFetch;
    Module._load = load;
    delete require.cache[require.resolve('../src/main/brain')];
  }
});
