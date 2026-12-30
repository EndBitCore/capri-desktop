'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LocalAgent, localConfig, selectedTools, FINISH_TOOL } = require('../src/main/local-agent');
const model = { name: 'local-model', file: 'local.gguf' };
const start = agent => agent.start({ goal: 'Создай файл и проверь результат', model, config: { provider: 'openai', apiKeys: { openai: 'secret' } } });

test('agent forces local backend, rejects missing model and excludes remote AI tools', () => {
  const cfg = localConfig({ provider: 'openai', apiKeys: { openai: 'secret' }, fullAccess: true }, model);
  assert.equal(cfg.provider, 'capri'); assert.deepEqual(cfg.apiKeys, {}); assert.equal(cfg.fullAccess, false);
  assert.throws(() => localConfig({}, null), /Локальная модель/);
  const tools = ['search_internet', 'inspect_file', 'read_file', 'run_command'].map(name => ({ function: { name } }));
  assert.deepEqual(selectedTools(tools, 'Прочитай файл').map(t => t.function.name), ['search_internet', 'read_file', 'ask_user', 'enable_tools', 'finish_task']);
});

test('requires verification AFTER the last change and finishes without extra generation', async () => {
  const agent = new LocalAgent({ execute: async session => {
    const before = await session.runTool('read_file', { path: 'a' }, async () => ({ ok: true }));
    await session.runTool('create_file', { path: 'a' }, async () => ({ ok: true }));
    assert.equal((await session.runTool('finish_task', { success: true, summary: 'готово', verifiedBy: [before.agentStep] })).ok, false);
    const after = await session.runTool('read_file', { path: 'a' }, async () => ({ ok: true, agentStep: 999, text: 'hello' }));
    assert.equal(after.agentStep, 3);
    const result = await session.runTool('finish_task', { success: true, summary: 'Проверено', verifiedBy: [after.agentStep] });
    assert.equal(session.finish([{ name: 'finish_task', result }]), 'Проверено');
    return 'Проверено';
  } });
  start(agent); await agent.wait();
  assert.equal(agent.snapshot().tasks[0].status, 'completed');
});

test('a verbal promise is not completed; failures remain failures', async () => {
  const agent = new LocalAgent({ execute: async () => 'Всё сделала!' });
  start(agent); await agent.wait(); assert.equal(agent.snapshot().tasks[0].status, 'failed');
});

test('single task, cancellation and repeated actions are bounded', async () => {
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  const agent = new LocalAgent({ execute: async session => { entered(); await new Promise(resolve => session.signal.addEventListener('abort', resolve, { once: true })); session.signal.throwIfAborted(); } });
  start(agent); await ready; assert.throws(() => start(agent), /Уже выполняется/); agent.stop(); await agent.wait();
  assert.equal(agent.snapshot().tasks[0].status, 'cancelled');
  let calls = 0;
  const repeated = new LocalAgent({ execute: async s => { for (let i = 0; i < 4; i++) await s.runTool('open_app', { name: 'test' }, async () => { calls++; return { ok: false }; }); } });
  start(repeated); await repeated.wait(); assert.equal(calls, 2); assert.equal(repeated.snapshot().tasks[0].status, 'cancelled');
});

test('restart preserves history without replaying unfinished actions or approval', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-agent-test-'));
  const file = path.join(dir, 'tasks.json');
  try {
    fs.writeFileSync(file, JSON.stringify([{ id: 'a', status: 'waiting', approval: { id: 1 } }]));
    const agent = new LocalAgent({ file, execute: () => { throw Error('must not run'); } });
    assert.equal(agent.running, false); assert.equal(agent.snapshot().tasks[0].status, 'interrupted'); assert.equal(agent.snapshot().tasks[0].approval, null);
  } finally { fs.rmSync(file, { force: true }); fs.rmdirSync(dir); }
});

test('host sends every reasoning request to local capri even with cloud settings', async () => {
  const { createLocalAgentHost } = require('../src/main/local-agent-host');
  const calls = [];
  const agent = createLocalAgentHost({
    llm: { chat: async (provider, cfg, request) => {
      calls.push(provider); assert.equal(provider, 'capri'); assert.deepEqual(cfg.apiKeys, {}); assert.equal(request.singleTask, true);
      request.onRound();
      const observation = await request.runTool('read_file', { path: 'a' });
      const result = await request.runTool('finish_task', { success: true, summary: 'Прочитано', verifiedBy: [observation.agentStep] });
      return request.finish([{ name: 'finish_task', result }]);
    } }, pctools: { TOOLS: [{ function: { name: 'read_file' } }, FINISH_TOOL], run: async () => ({ ok: true, text: 'content' }) }, display: () => ({}), onChange: () => {},
  });
  agent.start({ goal: 'Прочитай файл a', model, config: {} }); await agent.wait(); assert.deepEqual(calls, ['capri']); assert.equal(agent.snapshot().tasks[0].status, 'completed');
});


test('local browser tools include research and interactive GUI for website tasks', () => {
  const names = ['search_internet', 'read_webpage', 'open_website', 'web_search', 'use_pc', 'read_screen'];
  const tools = selectedTools(names.map(name => ({ function: { name } })), 'Открой сайт в браузере и заполни форму');
  for (const name of names) assert.ok(tools.some(t => t.function.name === name), name);
});

test('question waits for the user and does not count as verification', async () => {
  const { createLocalAgentHost } = require('../src/main/local-agent-host');
  const questions = [], waiting = [];
  const agent = createLocalAgentHost({
    llm: { chat: async (_provider, _cfg, request) => {
      const answer = await request.runTool('ask_user', { question: 'Использовать браузер?', options: ['Да', 'Нет'], reason: 'Страница требует входа.' });
      assert.equal(answer.answer, 'Нет');
      assert.equal((await request.runTool('finish_task', { success: true, summary: 'Готово', verifiedBy: [] })).ok, false);
      const result = await request.runTool('finish_task', { success: false, summary: 'Нужен доступ к странице', verifiedBy: [] });
      return request.finish([{ name: 'finish_task', result }]);
    } },
    pctools: { TOOLS: [], run: () => { throw Error('question must not invoke PC tools'); } },
    confirm: async request => { questions.push(request); return 'Нет'; },
    onChange: state => waiting.push(state.tasks[0]?.status), display: () => ({}),
  });
  start(agent); await agent.wait();
  assert.equal(questions.length, 1); assert.ok(waiting.includes('waiting'));
  assert.equal(agent.snapshot().tasks[0].message, 'Нужен доступ к странице');
});


test('an observed successful change is preserved when the model omits finish_task', async () => {
 const agent=new LocalAgent({execute:async session=>{
   await session.runTool('open_app',{name:'Notepad'},async()=>({ok:true}));
   return 'Действий не выполнено.';
 }});
 start(agent);await agent.wait();const task=agent.snapshot().tasks[0];
 assert.equal(task.status,'unverified');assert.match(task.message,/Не удалось подтвердить результат/);
});

test('local discovery loads command tools on demand; denial blocks alternative mutations',async()=>{
 const {createLocalAgentHost}=require('../src/main/local-agent-host');let executed=0;
 const agent=createLocalAgentHost({llm:{chat:async(_provider,_cfg,request)=>{
   assert.ok(!request.tools.some(t=>t.function.name==='run_command'));
   await request.runTool('enable_tools',{group:'system'});
   assert.ok(request.tools.some(t=>t.function.name==='run_command'));
   const reply=await request.runTool('ask_user',{question:'Какую программу?',options:['A','B']});assert.equal(reply.answer,'Serein');
   assert.equal((await request.runTool('uninstall_app',{name:'Serein'})).declined,true);
   assert.equal((await request.runTool('run_command',{command:'anything'})).declined,true);
   await request.runTool('list_installed_apps',{});
   assert.equal((await request.runTool('finish_task',{success:true,summary:'Удалено',verifiedBy:[2]})).ok,false);
   return '';
 }},pctools:{TOOLS:['run_command','uninstall_app','list_installed_apps'].map(name=>({function:{name}})),run:async name=>{executed++;return name==='uninstall_app'?{ok:false,declined:true,error:'the user said no'}:{ok:true};}},confirm:async()=> 'Serein',display:()=>({})});
 agent.start({goal:'удали seiren',model,config:{}});await agent.wait();assert.equal(executed,2);assert.equal(agent.snapshot().tasks[0].status,'failed');
});

 test('product lookup uses web tools without invented local paths', () => {
  const tools = ['search_internet', 'read_webpage', 'find_files', 'list_folder', 'read_file', 'open_path'].map(name => ({ function: { name } }));
  const names = goal => selectedTools(tools, goal).map(t => t.function.name);
  assert.deepEqual(names('найди meta ray ban'), ['search_internet', 'read_webpage', 'ask_user', 'enable_tools', 'finish_task']);
  assert(names('найди файл на D:').includes('find_files'));
  assert(names('найди папку Downloads').includes('list_folder'));
 });
