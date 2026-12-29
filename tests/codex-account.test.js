'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const { PassThrough, Writable } = require('node:stream');
const { codexAccount } = require('../src/main/codex-account');
const { findWindowsCodex } = require('../src/main/codex-launch');

test('startup without explicit Codex selection stays offline, confirmation populates the cached catalog', async () => {
  const source = require('node:fs').readFileSync(require.resolve('../src/main/main'), 'utf8');
  const cfg = {provider:'chatgptplan',chatModel:'saved-model'};
  const account = {status:'connected', models:[{id:'another-model'}, {id:'saved-model'}]};
  let queries = 0;
  const scope = {
    config:{load:()=>cfg}, chatModels:null, chatError:null, chatErrorCode:null,
    modelsFlight:null, modelsStamp:null, modelsCheckedAt:0,
    chatgptAccount:{snapshot:()=>{ queries++; return account; }, check:()=>assert.fail('Unexpected sign-in')},
    mainframe:{changed(){}}, rebuildTray(){}, require:id=>require('../src/main/'+id)
  };
  const code = source.slice(source.indexOf('function pickModel(cfg'),source.indexOf('// Whether you\'re signed in to Ollama'));
  require('node:vm').runInNewContext(code, scope);
  for (const model of [null, 'saved-model']) {
    cfg.chatModel = model;
    await scope.refreshModels(true);
    assert.equal(scope.pickModel(), null);
    assert.equal(scope.chatErrorCode, 'nomodel');
  }
  assert.equal(queries, 0);
  cfg.confirmedCodexModel = cfg.chatModel;
  await scope.refreshModels(true);
  assert.equal(scope.pickModel(), 'saved-model');
  account.models.pop();
  await scope.refreshModels(true);
  assert.equal(scope.pickModel(), null);
  cfg.provider = 'ollama';
  assert.equal(scope.pickModel(), null);
});

test('Windows resolves the Store installation when Codex is absent from PATH', async () => {
  const executable = 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_current\\app\\resources\\codex.exe';
  const detected = await findWindowsCodex({SystemRoot:'C:\\Windows'}, async command =>
    command.endsWith('powershell.exe') ? executable + '\r\n' : '', async candidate => candidate === executable);
  assert.equal(detected, executable);
});

function fixture(authUrl = 'https://auth.openai.com/oauth/authorize') {
  const methods = [];
  const opened = [];
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  let account = null;
  const send = msg => child.stdout.write(JSON.stringify(msg) + '\n');
  child.stdin = new Writable({
    write(chunk, _, done) {
      const {id, method, params} = JSON.parse(chunk.toString());
      methods.push(method);
      if (id) {
        const result = method === 'account/read' ? {account} :
          method === 'account/login/start' ? {type:'chatgpt', authUrl, loginId:'flow-1'} :
          method === 'account/rateLimits/read' ? {rateLimits:{primary:{usedPercent:99,windowDurationMins:15}},
            rateLimitsByLimitId:{codex:{primary:{usedPercent:25,windowDurationMins:300,resetsAt:1781654400},
              secondary:{usedPercent:0,windowDurationMins:10080}}}} :
          method === 'model/list' ? (params.cursor ? {data:[{model:'second-model'}]} :
            {data:[{model:'first-model', displayName:'First model', isDefault:true},
              {model:'hidden-model', hidden:true}], nextCursor:'page-2'}) : {};
        queueMicrotask(() => send({id, result}));
      }
      done();
    },
  });
  const service = codexAccount({launch: () => child, openExternal: async url => opened.push(url)});
  return {
    service, methods, opened, child,
    complete(loginId) {
      account = {type:'chatgpt', email:'hidden@example.com', planType:'plus'};
      send({method:'account/login/completed', params:{loginId, success:true}});
    },
  };
}

test('browser sign-in waits for matching completion and returns a masked email', async t => {
  const {service, methods, opened, complete} = fixture();
  t.after(() => service.cancel());
  assert.deepEqual(await service.signIn(), {status:'waiting'});
  assert.deepEqual(methods, ['initialize', 'initialized', 'account/read', 'account/login/start']);
  assert.deepEqual(opened, ['https://auth.openai.com/oauth/authorize']);
  complete('unrelated');
  assert.equal(service.snapshot().status, 'waiting');
  complete('flow-1');
  await new Promise(setImmediate);
  assert.deepEqual(service.snapshot(), {status:'connected', maskedEmail:'hi•••@example.com', plan:'plus',
    models:[{id:'first-model', label:'First model', isDefault:true}, {id:'second-model', label:'second-model', isDefault:false}],
    usage:[{minutes:300, used:25, resetsAt:1781654400}, {minutes:10080, used:0, resetsAt:null}]});
});

test('cancel closes the server and requests cancellation of its login', async () => {
  const {service, methods, child} = fixture();
  await service.signIn();
  assert.deepEqual(service.cancel(), {status:'signedOut'});
  assert.equal(child.stdin.writableEnded, true);
  assert.ok(methods.includes('account/login/cancel'));
});

test('an unexpected login origin is never opened', async () => {
  const {service, opened} = fixture('https://auth.openai.com.example.net/');
  assert.equal((await service.signIn()).status, 'error');
  assert.deepEqual(opened, []);
});
