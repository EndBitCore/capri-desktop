'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/main/main.js'), 'utf8');
function declaration(name) {
  const start = source.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `${name} must be available outside the IPC registration`);
  const end = source.indexOf('\n}', start) + 2;
  return source.slice(start, end);
}

function fixture({ installed = true, existing = false, fail = false, blocked = false, overlay = true } = {}) {
  const events = [], bars = [], patches = [];
  let changed = 0, pulls = 0, running = installed;
  const model = 'R4C3R/gemma-3-4b-it-heretic:q5_k_m';
  const ctx = vm.createContext({
    AbortController,
    overlay: overlay ? { webContents: { send: (channel, payload) => events.push({ channel, payload }) } } : null,
    downloads: { busy: () => false }, pulling: null, ollamaPull: null,
    ollama: { models: async () => running ? (existing ? [model] : []) : null },
    setup: {
      ollamaState: async () => ({ installed: false, winget: true }),
      installOllama: async (onLine) => { onLine('Installing Ollama'); return { ok: true }; },
      startOllama: async () => { running = true; return { ok: true }; },
    },
    UNCENSORED_MODEL: model,
    HERETIC_HF_MODEL: 'hf.co/saidutta69/gemma-3-4b-it-heretic:Q5_K_M',
    fetchModel: async (name, onProgress) => {
      pulls++;
      if (blocked && name === model) throw new Error('redirect target not allowed: cloudflare');
      onProgress({ completed: 50, total: 100 });
      if (fail) throw new Error('network failed');
      onProgress({ completed: 100, total: 100 });
      return name;
    },
    updateConfig: (patch) => patches.push(patch),
    refreshModels: async () => {}, scanLocal: async () => {},
    mainframe: { dl: (payload) => bars.push(payload), changed: () => changed++ },
  });
  vm.runInContext(`${declaration('progress')}\n${declaration('mainframeAct')}`, ctx);
  return { ctx, events, bars, patches, model, changed: () => changed, pulls: () => pulls };
}

test('Gemma download reports progress, enables adult mode and clears download state', async () => {
  const f = fixture();
  assert.equal((await f.ctx.mainframeAct('gemmaUncensored')).model, f.model);
  assert.deepEqual(f.events.map(e => [e.channel, e.payload.kind, e.payload.completed]), [
    ['setup:progress', 'pull', 50], ['setup:progress', 'pull', 100],
  ]);
  assert.deepEqual(f.bars.map(b => b.pull.pct), [50, 100]);
  assert.equal(f.patches.at(-1).adultMode, true);
  assert.equal(f.ctx.pulling, null);
  assert.equal(f.ctx.ollamaPull, null);
  assert.equal(f.changed(), 1);
});

test('Ollama installation can report progress before Gemma download', async () => {
  const f = fixture({ installed: false });
  await f.ctx.mainframeAct('gemmaUncensored');
  assert.equal(f.events[0].payload.kind, 'install');
  assert.equal(f.pulls(), 1);
});

test('download works without an overlay window', async () => {
  const f = fixture({ overlay: false });
  await f.ctx.mainframeAct('gemmaUncensored');
  assert.equal(f.events.length, 0);
  assert.equal(f.bars.length, 2);
});

test('download failure clears state and preserves the actual error', async () => {
  const f = fixture({ fail: true });
  await assert.rejects(f.ctx.mainframeAct('gemmaUncensored'), /network failed/);
  assert.equal(f.ctx.pulling, null);
  assert.equal(f.ctx.ollamaPull, null);
  assert.equal(f.changed(), 1);
});

test('already installed Gemma is selected without downloading', async () => {
  const f = fixture({ existing: true });
  await f.ctx.mainframeAct('gemmaUncensored');
  assert.equal(f.pulls(), 0);
  assert.equal(f.patches[0].chatModel, f.model);
  assert.equal(f.patches[0].provider, 'ollama');
});

test('blocked Ollama registry retries the Hugging Face model', async () => {
  const f = fixture({ blocked: true });
  const result = await f.ctx.mainframeAct('gemmaUncensored');
  assert.equal(result.model, 'hf.co/saidutta69/gemma-3-4b-it-heretic:Q5_K_M');
  assert.equal(f.pulls(), 2);
  assert.equal(f.ctx.ollamaPull, null);
});
