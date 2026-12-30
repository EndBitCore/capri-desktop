'use strict';

// Her own brain and hands, with Electron, her sibling's folders and the brain's server faked:
// finding her sibling's things, the server's command line, the tool-calling loop, and the keys she presses.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Module = require('node:module');

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-brain-'));
const local = path.join(data, 'Local');
process.env.LOCALAPPDATA = local;
const touch = (p, size = 1) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(size)); };

// her sibling's folders, as the native Capri leaves them
const B = path.join(local, 'Capri');
touch(path.join(B, 'brain/engine-b11669/llama-server.exe'));
touch(path.join(B, 'brain/models/gemma-4-E4B-it-Q4_0.gguf'), 4000);
touch(path.join(B, 'brain/models/mmproj-gemma-4-E4B-it-Q8_0.gguf'), 10);
for (const f of ['encoder.int8.onnx', 'decoder.onnx', 'joiner.onnx', 'tokens.txt']) touch(path.join(B, 'ears/giga-am-v3-ru', f));

const fakeElectron = {
  app: { getPath: () => path.join(data, 'userData') },
  shell: { openExternal: async () => {}, openPath: async () => '', showItemInFolder: () => {} },
  clipboard: { readText: () => '', writeText: () => {} },
  screen: {}, desktopCapturer: {}, safeStorage: { isEncryptionAvailable: () => false },
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'electron' ? fakeElectron : load.call(this, request, ...rest);
};
const sibling = require('../src/main/sibling');
const brain = require('../src/main/brain');
const llm = require('../src/main/llm');
const pctools = require('../src/main/pctools');
const computer = require('../src/main/computer');
Module._load = load;

// her own folder (sibling.root()'s default now) isn't %LOCALAPPDATA%\Capri any more: pointed at the native
// sibling's old spot directly, the way her settings (or the one-time migration, main.js) would
require('../src/main/config').save({ capriData: B });

test('her sibling’s brain is found where the native Capri keeps it', () => {
  const b = sibling.brain();
  assert.deepEqual(b.models.map((m) => m.name), ['gemma-4-E4B-it-Q4_0']);
  assert.ok(b.models[0].eyes.endsWith('mmproj-gemma-4-E4B-it-Q8_0.gguf'), 'her eyes (vision) go with her brain');
});

test('a model-specific dot-mmproj is attached only to its matching model', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-vision-'));
  try {
    touch(path.join(dir,'brain/engine-test/llama-server.exe'));
    touch(path.join(dir,'brain/models/gemma-3-4b-it-heretic-Q5_K_M.gguf'));
    touch(path.join(dir,'brain/models/gemma-3-4b-it-heretic.mmproj-Q8_0.gguf'));
    touch(path.join(dir,'brain/models/gemma-4-E4B-it-Q4_0.gguf'));
    const found=sibling.brain(dir);
    assert.equal(found.models.length,2);
    assert.match(found.models.find(m=>m.name==='gemma-3-4b-it-heretic-Q5_K_M').eyes,/heretic\.mmproj-Q8_0\.gguf$/);
    assert.equal(found.models.find(m=>m.name==='gemma-4-E4B-it-Q4_0').eyes,null);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('split GGUF parts are listed as one model and incomplete downloads explain the missing part', async () => {
  const cfg = require('../src/main/config');
  const previous = { ...cfg.load() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-split-'));
  try {
    touch(path.join(dir, 'brain/engine-test/llama-server.exe'));
    const name = 'qwen2.5-7b-instruct-q4_0';
    touch(path.join(dir, `brain/models/${name}-00001-of-00003.gguf`));
    touch(path.join(dir, `brain/models/${name}-00003-of-00003.gguf`));
    cfg.save({ capriData: dir });
    assert.deepEqual(sibling.ggufs(), [`${name}-00001-of-00003`]);
    assert.equal(sibling.brain().models.length, 1);
    await assert.rejects(brain.ensure(`${name}-00001-of-00003`), /Отсутствует .*00002-of-00003/);
    await assert.rejects(brain.ensure('missing-model'), /Выбранная модель missing-model отсутствует/);
  } finally {
    cfg.save(previous);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('OCR text keeps approximate screen location instead of inventing a source', () => {
  const result=computer.textLocations([{text:'Название',x:810,y:30,w:100,h:20},{text:'Кнопка',x:20,y:800,w:80,h:20}],{width:1000,height:900});
  assert.deepEqual(result,[{text:'Название',horizontal:'справа',vertical:'вверху'},{text:'Кнопка',horizontal:'слева',vertical:'внизу'}]);
});

test('the brain server starts like her sibling’s, with her eyes, room for tools and a kept prompt', () => {
  const a = brain.args(brain.pick(), 4321, false);
  const at = (flag) => a[a.indexOf(flag) + 1];
  assert.ok(at('-m').endsWith('gemma-4-E4B-it-Q4_0.gguf'));
  assert.ok(at('--mmproj').includes('mmproj'));
  assert.equal(at('--port'), '4321');
  assert.equal(at('--host'), '127.0.0.1');
  assert.equal(at('-c'), '8192');
  assert.ok(a.includes('--jinja'));
  assert.equal(at('--reasoning'), 'off');
  assert.ok(Number(at('-t')) <= 4, 'leave CPU threads for the desktop');
  // (v88) fast: llama.cpp's own polling (no wake-up delay between her words); the polling is switched off in 'saver'
  assert.ok(a.includes('--poll'));
  // (v83) fast by default: big batches on the card, normal priority, loaded half an hour
  assert.equal(at('--prio'), '-1');
  assert.equal(at('-ub'), '128');
  assert.equal(at('-b'), '512');
  assert.equal(at('--sleep-idle-seconds'), '60');
  assert.equal(at('-ngl'), '999', 'explicitly offload all available layers to the GPU');
  const cpu = brain.args(brain.pick(), 1, true);
  assert.ok(cpu.includes('--no-mmproj-offload'), 'the processor when the card fails');
  assert.equal(cpu[cpu.indexOf('-b') + 1], '512', 'small batches on the processor');
  // 'saver': the gentle way
  const config = require('../src/main/config');
  config.save({ brainSpeed: 'saver' });
  const g = brain.args(brain.pick(), 4321, false);
  const gat = (flag) => g[g.indexOf(flag) + 1];
  assert.equal(gat('--prio'), '-1');
  assert.equal(gat('-ub'), '128');
  assert.equal(gat('--sleep-idle-seconds'), '60');
  assert.equal(gat('--poll'), '0');
  assert.equal(brain.speed(), 'saver');
  config.save({ brainSpeed: 'fast' });
  assert.equal(brain.speed(), 'fast');
});

test('gaming bounds inference work even when fast mode is selected, and restores normal settings afterwards', () => {
  const config = require('../src/main/config');
  const previous = { ...config.load() };
  try {
    config.save({ brainSpeed: 'fast' });
    brain.setGameMode(true);
    const args = brain.args(brain.pick(), 4321, false);
    const at = flag => args[args.indexOf(flag) + 1];
    assert.ok(Number(at('-t')) <= 2);
    assert.ok(Number(at('-tb')) <= 2);
    assert.equal(at('--prio'), '-1');
    assert.equal(at('--poll'), '0');
    assert.equal(at('-b'), '128');
    assert.equal(at('-ub'), '64');
    assert.equal(at('--sleep-idle-seconds'), '30');
    brain.setGameMode(false);
    const normal = brain.args(brain.pick(), 4321, false);
    assert.equal(normal[normal.indexOf('-b') + 1], '2048');
  } finally {
    brain.setGameMode(false);
    config.save(previous);
  }
});

test('her brain is offered as a provider, with her hands', async () => {
  assert.equal(llm.PROVIDERS.capri.kind, 'capri');
  assert.equal(llm.toolsFor('capri'), true);
  assert.equal(llm.toolsFor('ollama'), true);
  assert.equal(llm.toolsFor('claude'), false);
  assert.deepEqual(await llm.models('capri', {}), ['gemma-4-E4B-it-Q4_0']);
});

test('legacy deep-mode config is ignored and saver keeps local context bounded',()=>{
 const cfg=require('../src/main/config');const previous={...cfg.load()};
 try{
  fs.mkdirSync(path.dirname(cfg.file()),{recursive:true});
  fs.writeFileSync(cfg.file(),JSON.stringify({...previous,deepMode:true,deepProvider:'openai',deepModel:'strong',brainContext:24000,brainSpeed:'saver'}));
  const loaded=cfg.load(true);
  for(const key of ['deepMode','deepProvider','deepModel'])assert.equal(Object.hasOwn(loaded,key),false);
  assert.equal(require('../src/main/settings-contract').acceptsSetting('deepMode',true),false);
  const args=brain.args(brain.pick(),4321,false);assert.equal(args[args.indexOf('-c')+1],'8192');
 }finally{cfg.save(previous);}
});

// A fake OpenAI-style server: the first answer asks for a tool (in streamed pieces), the second talks.
function fakeServer(rounds) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push(JSON.parse(body));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const delta of rounds[seen.length - 1]) res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, seen, url: `http://127.0.0.1:${server.address().port}/v1` })));
}

test('the tool loop: she calls a tool, reads its result, then answers', async () => {
  const { server, seen, url } = await fakeServer([
    [
      { content: 'Секунду. ' },
      { tool_calls: [{ index: 0, id: 'c1', function: { name: 'set_volume', arguments: '{"lev' } }] },
      { tool_calls: [{ index: 0, function: { arguments: 'el": 30}' } }] },
    ],
    [{ content: 'Громкость 30, choom.' }],
  ]);
  const ran = [];
  const pieces = [];
  try {
    const text = await llm.chat('custom', { customUrl: url }, {
      model: 'm', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'сделай потише' }],
      tools: pctools.TOOLS, runTool: async (name, args) => { ran.push([name, args]); return { ok: true, level: 30 }; },
    }, (p) => pieces.push(p), new AbortController().signal);
    assert.deepEqual(ran, [['set_volume', { level: 30 }]]);
    assert.equal(text, 'Громкость 30, choom.');
    assert.equal(seen[0].tools.length, pctools.TOOLS.length);
    const second = seen[1].messages;
    assert.equal(second.at(-2).tool_calls[0].function.name, 'set_volume');
    assert.equal(second.at(-1).role, 'tool');
    assert.equal(JSON.parse(second.at(-1).content).level, 30);
  } finally {
    server.close();
  }
});

test('without tools it streams as before', async () => {
  const { server, seen, url } = await fakeServer([[{ content: 'Hi ' }, { content: 'choom' }]]);
  try {
    const text = await llm.chat('custom', { customUrl: url }, { model: 'm', messages: [{ role: 'user', content: 'hi' }] }, () => {}, new AbortController().signal);
    assert.equal(text, 'Hi choom');
    assert.equal(seen[0].tools, undefined);
  } finally {
    server.close();
  }
});

test('every tool has a name, a description and object parameters', () => {
  const names = new Set();
  for (const t of pctools.TOOLS) {
    assert.equal(t.type, 'function');
    assert.ok(t.function.name && t.function.description);
    assert.equal(t.function.parameters.type, 'object');
    names.add(t.function.name);
  }
  for (const n of ['open_app', 'close_app', 'run_command', 'press_keys', 'type_text', 'power']) assert.ok(names.has(n), n);
});

test('key combinations become virtual keys, unknown ones are refused', () => {
  assert.deepEqual(pctools.keyCodes('ctrl+shift+esc'), [0x11, 0x10, 0x1b]);
  assert.deepEqual(pctools.keyCodes('Win+D'), [0x5b, 0x44]);
  assert.deepEqual(pctools.keyCodes('alt+f4'), [0x12, 0x73]);
  assert.equal(pctools.keyCodes('ctrl+banana'), null);
});

test('power effects require Windows acceptance and preserve requested seconds',{skip:process.platform!=='win32'},async t=>{
  const system=require('../src/main/system');
  const calls=[],effects=[];
  t.mock.method(system,'act',async request=>{calls.push(request);return request.what==='shutdown';});
  const ctx={confirm:async()=>true,did:(...args)=>effects.push(args)};
  assert.equal((await pctools.run('power',{action:'shutdown',seconds:1800},ctx)).windowsAccepted,true);
  assert.equal(calls[0].seconds,1800);
  assert.equal((await pctools.run('power',{action:'cancel'},ctx)).ok,false);
  assert.equal(effects.length,1);
});

test('risky tools wait for a yes, and a no stops them', async () => {
  const asked = [];
  const no = { confirm: async (a) => { asked.push(a.kind); return false; } };
  const plat = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    // re-required as on Windows
    delete require.cache[require.resolve('../src/main/pctools')];
    Module._load = function (request, ...rest) { return request === 'electron' ? fakeElectron : load.call(this, request, ...rest); };
    const win = require('../src/main/pctools');
    Module._load = load;
    const r1 = await win.run('run_command', { command: 'Remove-Item C:\\x', why: 'test' }, no);
    const r2 = await win.run('power', { action: 'shutdown' }, no);
    assert.deepEqual(asked, ['command', 'power']);
    assert.equal(r1.ok, false);
    assert.equal(r2.ok, false);
  } finally {
    Object.defineProperty(process, 'platform', plat);
  }
});

test('her ears: GigaAM v3 for Russian, with punctuation tidied', () => {
  const ears = require('../src/main/ears');
  assert.deepEqual(Object.keys(ears.MODELS), ['gigaam3']);
  assert.equal(ears.suggest('ru'), 'gigaam3');
  assert.equal(ears.suggest('en'), null);
  assert.equal(ears.tidy('  открой discord , пожалуйста .'), 'Открой discord, пожалуйста.');
  assert.equal(ears.tidy('what time is it ?'), 'What time is it?');
  assert.equal(ears.tidy(''), '');
});

test('a program\'s process from what you call it', () => {
  const apps = require('../src/main/apps');
  assert.ok(apps.processNames('хром').includes('chrome'));
  assert.ok(apps.processNames('Discord.exe').includes('discord'));
  assert.ok(apps.processNames('стим').includes('steam'));
  assert.ok(apps.processNames('ватсап').includes('whatsapp'));
});

test('v46: where her brain thinks, as picked in her Settings (graphics card, both, processor)', () => {
  const config = require('../src/main/config');
  const m = brain.pick();
  config.save({ brainDevice: 'cpu' });
  assert.equal(brain.wantedLevel(m), 2);
  config.save({ brainDevice: 'hybrid' });
  assert.equal(brain.wantedLevel(m), 1);
  const h = brain.args(m, 1, 1);
  assert.equal(h[h.indexOf('-ngl') + 1], '18', 'a model that is not a mixture of experts splits its layers');
  assert.ok(brain.args({ ...m, name: 'gemma-4-26B-A4B-it-Q4_0' }, 1, 1).includes('--cpu-moe'), 'a mixture of experts keeps its experts on the processor');
  config.save({ brainDevice: 'gpu' });
  assert.equal(brain.wantedLevel(m), 0);
  config.save({ brainDevice: 'auto' });
  assert.equal(brain.wantedLevel(m), 0);
});
