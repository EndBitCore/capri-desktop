'use strict';
// Her brain on your own plan (llm.js): fake `claude` and `codex` programs on the PATH stand in for the real ones.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-plan-data-'));
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { app: { getPath: () => process.env.LOCALAPPDATA, isPackaged: false }, safeStorage: { isEncryptionAvailable: () => false } };
  return load.call(this, request, ...rest);
};

const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-plan-'));
const script = (name, body) => {
  const file = path.join(bin, name);
  fs.writeFileSync(file, `#!/usr/bin/env node\n${body}`);
  fs.chmodSync(file, 0o755);
  if (process.platform === 'win32') {
    fs.writeFileSync(`${file}.cmd`, `@"${process.execPath}" "${file}" %*\r\n`);
  }
};
const stdin = "const read = () => require('fs').readFileSync(0, 'utf8');";
// Claude Code: asks for a tool the first time, answers once it has the tool's result
script('claude', `${stdin}
const a = process.argv.slice(2);
require('fs').appendFileSync(${JSON.stringify(path.join(bin,'claude-args.jsonl'))}, JSON.stringify(a)+'\\n');
if (a[0] === '--version') { console.log('2.0.0 (Claude Code)'); process.exit(0); }
if (a[0] === 'auth') { console.log(JSON.stringify({ loggedIn: process.env.FAKE_SIGNED_OUT !== '1' })); process.exit(process.env.FAKE_SIGNED_OUT === '1' ? 1 : 0); }
if (!a.includes('--tools')) { console.error('error: unknown option --tools'); process.exit(2); }
const text = /Tool result/.test(read()) ? 'Done, Notepad is open.' : '<tool_call>{"name":"open_app","arguments":{"name":"notepad"}}</tool_call>';
console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } }));
console.log(JSON.stringify({ type: 'result', result: text, is_error: false }));
`);
// Codex: the last message goes to the file named by -o
script('codex', `${stdin}
const a = process.argv.slice(2);
require('fs').appendFileSync(${JSON.stringify(path.join(bin,'codex-args.jsonl'))}, JSON.stringify(a)+'\\n');
if (a[0] === '--version') { console.log('codex-cli 0.1.0'); process.exit(0); }
if (a[0] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); }
read();
const out = a[a.indexOf('-o') + 1];
require('fs').writeFileSync(out, 'Hello from Codex');
`);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
// Always use the fixture even if a real codex.exe takes precedence over a .cmd shim.
require('../src/main/codex-launch').codexCommand = async args => ({
  file:process.execPath, args:[path.join(bin,'codex'), ...args], options:{}
});
const llm = require('../src/main/llm');
test.after(() => { fs.rmSync(bin, { recursive: true, force: true }); fs.rmSync(process.env.LOCALAPPDATA, { recursive: true, force: true }); });

const tools = [{ type: 'function', function: { name: 'open_app', description: 'open a program', parameters: { type: 'object', properties: { name: { type: 'string' } } } } }];

test('the plan brains are listed without a key', () => {
  for (const id of ['claudeplan', 'chatgptplan']) {
    assert.equal(llm.PROVIDERS[id].plan, true);
    assert.equal(llm.PROVIDERS[id].env, undefined);
    assert.equal(llm.toolsFor(id), true);
  }
});

test('a Claude plan: her hands go through tool calls in words', async () => {
  assert.deepEqual(await llm.models('claudeplan', {}), ['Claude plan']);
  const ran = [];
  const pieces = [];
  const text = await llm.chat('claudeplan', {}, {
    model: 'Claude plan',
    messages: [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: 'open notepad' }],
    tools,
    runTool: async (name, args) => { ran.push([name, args]); return { ok: true }; },
  }, (p) => pieces.push(p), new AbortController().signal);
  assert.deepEqual(ran, [['open_app', { name: 'notepad' }]]);
  assert.match(text, /Notepad is open/);
  assert.doesNotMatch(text, /tool_call/);
});

test('a ChatGPT plan answers through Codex', async () => {
  assert.deepEqual(await llm.models('chatgptplan', {}), ['ChatGPT plan']);
  const cfg = {provider:'chatgptplan', chatModel:'test-model', confirmedCodexModel:'test-model'};
  const text = await llm.chat('chatgptplan', cfg, { model: 'test-model', messages: [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: 'hi' }] }, () => {}, new AbortController().signal);
  assert.equal(text, 'Hello from Codex');
  const args = JSON.parse(fs.readFileSync(path.join(bin,'codex-args.jsonl'),'utf8').trim().split('\n').at(-1));
  assert.equal(args[args.indexOf('--model')+1], 'test-model');
});

test('no Codex process is started for an unconfirmed, missing or different model', async () => {
  const log = path.join(bin,'codex-args.jsonl');
  const before = fs.existsSync(log) ? fs.readFileSync(log,'utf8') : '';
  for (const [confirmedCodexModel, model] of [[null,'test-model'],['test-model',null],['test-model',undefined],['test-model','other'],['ChatGPT plan','ChatGPT plan']]) {
    const cfg = {provider:'chatgptplan', chatModel:'test-model', confirmedCodexModel};
    await assert.rejects(llm.chat('chatgptplan', cfg, {model, messages:[]}, ()=>{}), {code:'nomodel'});
  }
  assert.equal(fs.existsSync(log) ? fs.readFileSync(log,'utf8') : '', before);
});

test('all five levels reach the actual Claude and Codex process arguments', async () => {
  for (const [mode, effort] of Object.entries({fast:'low',basic:'medium',heavy:'high',extra:'xhigh',max:'max'})) {
    for (const [provider, cli] of [['claudeplan','claude'],['chatgptplan','codex']]) {
      await llm.chat(provider, {provider,chatModel:'Plan',confirmedCodexModel:'Plan',chatEffort:mode}, {model:'Plan',messages:[{role:'system',content:'Test'},{role:'user',content:'Tool result: hello'}]}, ()=>{},new AbortController().signal);
      const args = JSON.parse(fs.readFileSync(path.join(bin,`${cli}-args.jsonl`),'utf8').trim().split('\n').at(-1));
      if (cli === 'claude') assert.equal(args[args.indexOf('--effort')+1],effort);
      else { assert.ok(args.includes(`model_reasoning_effort=${effort}`)); assert.equal(args[args.indexOf('-s')+1],'read-only'); }
    }
  }
});

test('not signed in: a code her setup can show', async () => {
  process.env.FAKE_SIGNED_OUT = '1';
  await assert.rejects(llm.models('claudeplan', {}), (err) => err.code === 'nologin');
  delete process.env.FAKE_SIGNED_OUT;
});

test('not installed: a code and how to get it', async () => {
  const saved = process.env.PATH;
  process.env.PATH = '/nonexistent';
  await assert.rejects(llm.planCheck('claude'), (err) => err.code === 'nocli' && /Claude Code/.test(err.message));
  process.env.PATH = saved;
});

test('a limit reached on the plan is told as busy', () => {
  assert.equal(llm.planFail('claude', 'Claude usage limit reached').code, 'busy');
  assert.equal(llm.planFail('codex', 'Not logged in').code, 'nologin');
});
