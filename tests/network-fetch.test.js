'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('external HTTPS uses Electron proxy while local servers use Node fetch', async () => {
  const originalLoad = Module._load;
  const originalFetch = globalThis.fetch;
  const calls = [];
  Module._load = function (request, ...rest) {
    if (request === 'electron') return { net: { fetch: async url => { calls.push(['electron', url]); return { ok: true }; } } };
    return originalLoad.call(this, request, ...rest);
  };
  globalThis.fetch = async url => { calls.push(['node', url]); return { ok: true }; };
  try {
    delete require.cache[require.resolve('../src/main/network-fetch')];
    const fetch = require('../src/main/network-fetch');
    await fetch('https://openrouter.ai/api/v1/models');
    await fetch('http://127.0.0.1:57626/health');
    assert.deepEqual(calls, [
      ['electron', 'https://openrouter.ai/api/v1/models'],
      ['node', 'http://127.0.0.1:57626/health'],
    ]);
  } finally {
    Module._load = originalLoad;
    globalThis.fetch = originalFetch;
    delete require.cache[require.resolve('../src/main/network-fetch')];
  }
});
