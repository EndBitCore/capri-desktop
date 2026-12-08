'use strict';
// Her tools on any brain: calls written as text are read, and a server that refuses tools gets them in words.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-tc-'));
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { app: { getPath: () => process.env.LOCALAPPDATA, isPackaged: false }, safeStorage: { isEncryptionAvailable: () => false } };
  return load.call(this, request, ...rest);
};
const llm = require('../src/main/llm');

const names = ['open_app', 'remind'];

test('delete request survives a clarification and unknown spelling prompts the user instead of a shell retry',async()=>{
 const {TaskHarness,TaskLedger}=require('../src/main/task-harness');const {taskIntent}=require('../src/main/task-intent');
 const messages=[{role:'system',content:'Fixture'},{role:'user',content:'удали seiren'},{role:'assistant',content:'Что вы имеете в виду: игру, файл или программу?'},{role:'user',content:'программу'}];
 const intent=taskIntent('программу',messages),bodies=[],executed=[];let round=0,consents=0;
 const calls=[['uninstall_app',{name:'seiren'}],['ask_user',{question:'В системе найдена Serein. Вы имели в виду её?',options:['Serein','Другое приложение']}],['list_installed_apps',{query:'Serein'}],['uninstall_app',{id:'cz.viceverse.serein_fixture'}],['finish_task',{success:true,summary:'Удаление проверено',verifiedBy:[3]}]];
 const server=http.createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{bodies.push(JSON.parse(body));const [name,args]=calls[round++];res.setHeader('content-type','text/event-stream');res.end(`data: ${JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:'uninstall-'+round,type:'function',function:{name,arguments:JSON.stringify(args)}}]}}]})}\n\ndata: [DONE]\n\n`);});});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));llm.PROVIDERS.uninstallfixture={url:`http://127.0.0.1:${server.address().port}/v1`};
 const ctl=new AbortController();const harness=new TaskHarness({goal:intent.request,intent,model:'fixture',provider:'uninstallfixture',signal:ctl.signal,abort:()=>ctl.abort(),extensions:{tools:x=>x,list:()=>({skills:[],plugins:[]})},ledger:new TaskLedger(null),choose:async()=> 'Serein',runTool:async(name,args)=>{
   executed.push({name,args});
   if(name==='list_installed_apps')return {ok:true,apps:[{id:'cz.viceverse.serein_fixture',name:'Serein'}]};
   if(name==='uninstall_app'&&args.name==='seiren')return {ok:false,needsClarification:true,error:'No exact match; clarify spelling.'};
   assert.equal(name,'uninstall_app');assert.equal(args.id,'cz.viceverse.serein_fixture');consents++;return {ok:true,removed:true,name:'Serein'};
 }});
 const tools=harness.configure(['list_installed_apps','uninstall_app','run_command'].map(name=>({type:'function',function:{name,parameters:{type:'object',properties:{}}}})));
 try{
  const text=await llm.chat('uninstallfixture',{}, {model:'fixture',messages:[{role:'system',content:harness.prompt()},...messages.slice(1)],tools,singleTask:true,requireFinish:true,maxSteps:8,runTool:(n,a)=>harness.run(n,a),finish:r=>harness.finish(r),onRound:()=>harness.round()},()=>{},ctl.signal);
  assert.equal(harness.complete(text),'Удаление проверено');assert.equal(harness.task.status,'completed');assert.equal(consents,1);assert.equal(bodies.length,5);
  assert.ok(bodies[1].messages.every(m=>!String(m.content||'').includes('SYSTEM: that did not work or found nothing')));
  assert.ok(!executed.some(call=>call.name==='run_command'));assert.equal(harness.task.clarifications[0].answer,'Serein');
 }finally{server.close();delete llm.PROVIDERS.uninstallfixture;}
});

test('a desktop-app request cannot stream a fictional completion before creating and checking a real file',async()=>{
 const {TaskHarness,TaskLedger}=require('../src/main/task-harness');const fixture=path.join(process.env.LOCALAPPDATA,'snake.html');
 const html='<canvas id="game"></canvas><script>document.getElementById("game").getContext("2d").fillRect(0,0,10,10);</script>';
 const replies=[{content:'Готово, я уже создала змейку!'},...[
  ['create_file',{path:fixture,content:html}],['read_file',{path:fixture}],['finish_task',{success:true,summary:'Файл проверен',verifiedBy:[2]}]
 ].map(([name,args],i)=>({tool_calls:[{index:0,id:'artifact-'+i,type:'function',function:{name,arguments:JSON.stringify(args)}}]}))];
 let round=0;const server=http.createServer((req,res)=>{req.resume();req.on('end',()=>{res.setHeader('content-type','text/event-stream');const delta=replies[round++]||{content:'Не завершено'};res.end(`data: ${JSON.stringify({choices:[{delta}]})}\n\ndata: [DONE]\n\n`);});});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));llm.PROVIDERS.artifactfixture={url:`http://127.0.0.1:${server.address().port}/v1`,local:true};
 const ctl=new AbortController();const h=new TaskHarness({goal:'сделай змейку',model:'fixture',provider:'artifactfixture',signal:ctl.signal,abort:()=>ctl.abort(),ledger:new TaskLedger(null),extensions:{tools:x=>x,list:()=>({skills:[],plugins:[]})},runTool:async(name,args)=>{if(name==='create_file'){fs.writeFileSync(args.path,args.content);return {ok:true,saved:args.path};}return {ok:true,path:args.path,text:fs.readFileSync(args.path,'utf8')};}});
 const tools=h.configure(['create_file','read_file'].map(name=>({type:'function',function:{name,description:name,parameters:{type:'object',properties:{path:{type:'string'},content:{type:'string'}}}}})));
 const streamed=[];
 try {const text=await llm.chat('artifactfixture',{}, {model:'fixture',messages:[{role:'system',content:h.prompt()},{role:'user',content:h.goal}],tools,runTool:(n,a)=>h.run(n,a),singleTask:true,requireFinish:true,finish:r=>h.finish(r),onRound:()=>h.round(),stateNote:()=>h.stateNote(),maxTokens:h.intent.maxTokens},part=>streamed.push(part),ctl.signal);
  assert.equal(h.complete(text),'Файл проверен');assert.equal(h.task.status,'completed');assert.equal(round,4);assert.equal(streamed.join(''),'Файл проверен');assert.equal(fs.readFileSync(fixture,'utf8'),html);
 }finally{server.close();fs.rmSync(fixture,{force:true});}
});

test('API tool loop loads a specialist, returns a choice, verifies and exits without a second reviewer', async () => {
  const { TaskHarness, TaskLedger } = require('../src/main/task-harness');
  const bodies=[];let round=0;
  const calls=[['enable_tools',{group:'web'}],['ask_choice',{question:'Какой вариант?',options:['Первый','Второй']}],['read_webpage',{url:'https://example.com'}],['finish_task',{success:true,summary:'Проверено',verifiedBy:[1]}]];
  const server=http.createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{bodies.push(JSON.parse(body));const [name,args]=calls[round++];res.setHeader('content-type','text/event-stream');res.end(`data: ${JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:'c'+round,type:'function',function:{name,arguments:JSON.stringify(args)}}]}}]})}\n\ndata: [DONE]\n\n`);});});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  llm.PROVIDERS.harnessfixture={url:`http://127.0.0.1:${server.address().port}/v1`};
  const controller=new AbortController();
  const h=new TaskHarness({goal:'Подготовь ответ',model:'fixture',provider:'harnessfixture',signal:controller.signal,abort:()=>controller.abort(),extensions:{tools:x=>x,list:()=>({skills:[],plugins:[]})},ledger:new TaskLedger(null),choose:async()=> 'Второй',runTool:async()=>({ok:true,text:'fixture'})});
  const tools=h.configure([{type:'function',function:{name:'read_webpage',parameters:{type:'object',properties:{url:{type:'string'}}}}}]);
  try {
    const text=await llm.chat('harnessfixture',{}, {model:'fixture',messages:[{role:'system',content:h.prompt()},{role:'user',content:'Подготовь ответ'}],tools,runTool:(n,a)=>h.run(n,a),singleTask:true,requireFinish:'actions',stateNote:()=>h.stateNote(),finish:r=>h.finish(r),onRound:()=>h.round(),maxTokens:512},()=>{},controller.signal);
    assert.equal(h.complete(text),'Проверено');assert.equal(bodies.length,4);assert.ok(!bodies[0].tools.some(t=>t.function.name==='read_webpage'));assert.ok(bodies[1].tools.some(t=>t.function.name==='read_webpage'));
    assert.ok(bodies.every(body => !body.messages.some((m, i, list) => i > 0 && m.role === 'user' && list[i - 1].role === 'user')));
    assert.ok(bodies[2].messages.some(m=>m.role==='tool'&&m.content.includes('Второй')));
  }finally{server.close();}
});

test('verified task exits immediately after finish_task, without a summary model call', async () => {
  const { FINISH_TOOL } = require('../src/main/local-agent');
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      bodies.push(JSON.parse(body));
      res.setHeader('content-type', 'text/event-stream');
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'finish-1', type: 'function', function: { name: 'finish_task', arguments: JSON.stringify({ success: true, summary: 'Проверено', verifiedBy: [1] }) } }] } }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  llm.PROVIDERS.finishfixture = { url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  try {
    const text = await llm.chat('finishfixture', {}, { model: 'm', messages: [{ role: 'system', content: 'Test' }, { role: 'user', content: 'Создай файл, прочитай и проверь.' }], tools: [FINISH_TOOL], singleTask: true, requireFinish: true, maxTokens: 128, runTool: async () => ({ ok: true }), finish: ran => ran.some(item => item.name === 'finish_task' && item.result.ok) ? 'Проверено' : null }, () => {}, new AbortController().signal);
    assert.equal(text, 'Проверено'); assert.equal(bodies.length, 1); assert.equal(bodies[0].max_tokens, 128);
  } finally { server.close(); }
});

test('calls written as text, in every style', () => {
  const a = llm.written('Ща.\n<tool_call>{"name":"open_app","arguments":{"name":"Discord"}}</tool_call>', names);
  assert.deepEqual(a.calls.map((c) => [c.name, JSON.parse(c.arguments)]), [['open_app', { name: 'Discord' }]]);
  assert.equal(a.text, 'Ща.');
  const b = llm.written('open_app{"name":"Spotify"}', names);
  assert.equal(JSON.parse(b.calls[0].arguments).name, 'Spotify');
  assert.equal(b.text, '');
  const c = llm.written('call:remind{text:<|"|>позвонить маме<|"|>, in_minutes: 10}', names);
  assert.equal(c.calls[0].name, 'remind');
  assert.equal(JSON.parse(c.calls[0].arguments).in_minutes, 10);
  const d = llm.written('{"name":"nothing","arguments":{}} просто текст {да}', names);
  assert.equal(d.calls.length, 0);
  assert.match(d.text, /просто текст/);
  assert.equal(llm.written('<tool_call>{"name":"open_app","argum', names).calls.length, 0); // cut off
});

test('a server without tools gets them in her prompt, and the call is run', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const json = JSON.parse(body);
      bodies.push(json);
      if (json.tools) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"registry.ollama.ai/x does not support tools"}}'); }
      res.setHeader('content-type', 'text/event-stream');
      const said = bodies.length === 2 ? '<tool_call>{"name":"open_app","arguments":{"name":"Discord"}}</tool_call>' : 'Готово, открыла.';
      for (const piece of said.match(/.{1,7}/g)) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/v1`;
  llm.PROVIDERS.testlocal = { label: 't', url, local: true };
  const ran = [];
  const tools = [{ type: 'function', function: { name: 'open_app', description: 'Open an app', parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } } }];
  let streamed = '';
  const text = await llm.chat('testlocal', {}, {
    model: 'm', messages: [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: 'открой дискорд' }], tools,
    runTool: async (name, args) => { ran.push([name, args]); return { ok: true, opened: args.name }; },
  }, (p) => { streamed += p; }, new AbortController().signal);
  server.close();
  assert.deepEqual(ran, [['open_app', { name: 'Discord' }]]);
  assert.equal(text, 'Готово, открыла.');
  assert.ok(!/tool_call/.test(streamed));
  assert.match(bodies[1].messages[0].content, /open_app\(name: string\)/);
});

test('a brain that only says it did something is told nothing happened, and then does it', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      bodies.push(JSON.parse(body));
      res.setHeader('content-type', 'text/event-stream');
      const said = ['Создаю файл на рабочем столе!', '<tool_call>{"name":"create_file","arguments":{"path":"Desktop/a.txt","content":"hi"}}</tool_call>', 'Готово.'][bodies.length - 1];
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: said } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testnudge = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  const ran = [];
  const tools = [{ type: 'function', function: { name: 'create_file', description: 'Create a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }];
  await llm.chat('testnudge', {}, {
    model: 'm', messages: [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: 'создай файл a.txt на рабочем столе' }], tools,
    runTool: async (name, args) => { ran.push([name, args.path]); return { ok: true }; },
  }, () => {}, new AbortController().signal);
  server.close();
  assert.deepEqual(ran, [['create_file', 'Desktop/a.txt']]);
  assert.equal(bodies.length, 3);
  assert.match(bodies[1].messages.at(-1).content, /NOTHING happened/);
});

test('plain talk is not pushed into a tool', async () => {
  let calls = 0;
  const server = http.createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      calls++;
      res.setHeader('content-type', 'text/event-stream');
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Привет, choom. Файлы? Скучно.' } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testtalk = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  await llm.chat('testtalk', {}, {
    model: 'm', messages: [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: 'привет, как дела?' }],
    tools: [{ type: 'function', function: { name: 'open_app', description: 'x', parameters: { type: 'object', properties: {} } } }],
    runTool: async () => ({ ok: true }),
  }, () => {}, new AbortController().signal);
  server.close();
  assert.equal(calls, 1);
});

test('"давай" after her offer is a request: told nothing happened, she makes it', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      bodies.push(JSON.parse(body));
      res.setHeader('content-type', 'text/event-stream');
      const said = [
        'Я могу создать базовый калькулятор, но это будет очень просто.',
        '<tool_call>{"name":"create_file","arguments":{"path":"Desktop/calc.html","content":"<html>…</html>","open":true}}</tool_call>',
        'Готово, калькулятор на рабочем столе.',
      ][bodies.length - 1];
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: said } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testagree = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  const ran = [];
  const tools = [{ type: 'function', function: { name: 'create_file', description: 'Create a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }];
  await llm.chat('testagree', {}, {
    model: 'm',
    messages: [
      { role: 'system', content: 'You are Capri.' },
      { role: 'user', content: 'сможешь сделать калькулятор?' },
      { role: 'assistant', content: 'Я могу попытаться создать простой калькулятор, Тараскин.' },
      { role: 'user', content: 'давай\n\n(Note for you, never repeat it: Reply in one short sentence.)' },
    ],
    tools,
    runTool: async (name, args) => { ran.push([name, args.path]); return { ok: true }; },
  }, () => {}, new AbortController().signal);
  server.close();
  assert.deepEqual(ran, [['create_file', 'Desktop/calc.html']]);
});

test('her prompt is read ahead by a local brain, with the same tools as the real request', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { bodies.push(JSON.parse(body)); res.setHeader('content-type', 'application/json'); res.end('{"choices":[{"message":{"content":"."}}]}'); });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testwarm = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  llm.PROVIDERS.testcloud = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1` };
  const tools = [{ type: 'function', function: { name: 'open_app', description: 'x', parameters: { type: 'object', properties: {} } } }];
  const messages = [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: '…' }];
  await llm.prewarm('testwarm', {}, { model: 'm', messages, tools });
  await llm.prewarm('testcloud', {}, { model: 'm', messages, tools }); // online: never (it would cost)
  server.close();
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].max_tokens, 1);
  assert.deepEqual(bodies[0].tools, tools);
  assert.deepEqual(bodies[0].messages, messages);
});

test('a service\'s model list keeps only the best quick chat models, a local one is left alone', () => {
  const groq = llm.curate('groq', ['whisper-large-v3', 'playai-tts', 'meta-llama/llama-guard-4-12b', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'moonshotai/kimi-k2-instruct-0905', 'groq/compound']);
  assert.deepEqual(groq, ['openai/gpt-oss-120b', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'moonshotai/kimi-k2-instruct-0905']);
  const claude = llm.curate('anthropic', ['claude-sonnet-4-20250514', 'claude-sonnet-4-5-20250929', 'claude-haiku-4-5-20251001', 'claude-3-5-haiku-20241022']);
  assert.deepEqual(claude, ['claude-haiku-4-5-20251001', 'claude-sonnet-4-5-20250929']);
  const openai = llm.curate('openai', ['dall-e-3', 'whisper-1', 'text-embedding-3-small', 'gpt-4o', 'gpt-5-mini', 'gpt-5', 'gpt-5-2025-08-07']);
  assert.deepEqual(openai, ['gpt-5-mini', 'gpt-5', 'gpt-4o']);
  assert.ok(llm.curate('openai', Array.from({ length: 30 }, (_, i) => `gpt-5.${i}-mini`)).length <= 6);
  assert.deepEqual(llm.curate('lmstudio', ['my-model', 'text-embedding-x']), ['my-model', 'text-embedding-x']);
  assert.ok(!('deepseek' in llm.PROVIDERS) && !('mistral' in llm.PROVIDERS));
});

test('a call written her own way (<toolcall>, a made-up name) still runs the tool it means', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      bodies.push(JSON.parse(body));
      res.setHeader('content-type', 'text/event-stream');
      const said = ['Я очистила Корзину, Тараскин.\n<toolcall>\n{"name":"emptyrecyclebin","arguments":{}}</toolcall>', 'Корзина пуста: освободила 1.4 GB.'][bodies.length - 1];
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: said } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testalias = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  const ran = [];
  let streamed = '';
  const tools = [{ type: 'function', function: { name: 'recycle_bin', description: 'bin', parameters: { type: 'object', properties: { action: { type: 'string' } } } } }];
  await llm.chat('testalias', {}, {
    model: 'm', messages: [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: 'очисти корзину' }], tools,
    runTool: async (name, args) => { ran.push([name, args]); return { ok: true }; },
  }, (p) => { streamed += p; }, new AbortController().signal);
  server.close();
  assert.deepEqual(ran, [['recycle_bin', { action: 'empty' }]]);
  assert.ok(!/toolcall|emptyrecyclebin/.test(streamed), streamed);
});

test('a tool that does not exist: she is told the real names, and calls the right one', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      bodies.push(JSON.parse(body));
      res.setHeader('content-type', 'text/event-stream');
      const said = ['<tool_call>{"name":"wipe_trash_can","arguments":{}}</tool_call>', '<tool_call>{"name":"recycle_bin","arguments":{"action":"empty"}}</tool_call>', 'Готово.'][bodies.length - 1];
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: said } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testunknown = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  const ran = [];
  const tools = [{ type: 'function', function: { name: 'recycle_bin', description: 'bin', parameters: { type: 'object', properties: {} } } }];
  await llm.chat('testunknown', {}, {
    model: 'm', messages: [{ role: 'system', content: 'You are Capri.' }, { role: 'user', content: 'очисти корзину' }], tools,
    runTool: async (name, args) => { ran.push([name, args.action]); return { ok: true }; },
  }, () => {}, new AbortController().signal);
  server.close();
  assert.deepEqual(ran, [['recycle_bin', 'empty']]);
  assert.match(bodies[1].messages.at(-1).content, /no tool called "wipe_trash_can"/);
});

test('a simple action that worked is answered at once: no second round for her brain', async () => {
  let calls = 0;
  const server = http.createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      calls++;
      res.setHeader('content-type', 'text/event-stream');
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'set_volume', arguments: '{"level":50}' } }] } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testquick = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  const pc = require('../src/main/pctools');
  let said = '';
  await llm.chat('testquick', {}, {
    model: 'm', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'сделай звук на 50' }],
    tools: [{ type: 'function', function: { name: 'set_volume', description: 'v', parameters: { type: 'object', properties: {} } } }],
    runTool: async () => ({ ok: true, level: 50 }), quick: (ran) => pc.quickLine(ran, 'ru'),
  }, (p) => { said += p; }, new AbortController().signal);
  server.close();
  assert.equal(calls, 1);
  assert.match(said, /Громкость 50%/);
  assert.equal(pc.quickLine([{ name: 'set_volume', args: {}, result: { ok: false } }], 'ru'), null, 'a failure goes back to her brain');
  assert.equal(pc.quickLine([{ name: 'run_command', args: {}, result: { ok: true } }], 'ru'), null, 'a command\'s output goes back to her brain');
});

test('with full control, a refusal of what you asked is turned around: she does it', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      bodies.push(JSON.parse(body));
      res.setHeader('content-type', 'text/event-stream');
      const said = ['Не буду чистить систему, это слишком рискованно.', '<tool_call>{"name":"run_command","arguments":{"command":"winget uninstall Microsoft.Edge","why":"remove Edge","admin":true}}</tool_call>', 'Готово.'][bodies.length - 1];
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: said } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.testfull = { label: 't', url: `http://127.0.0.1:${server.address().port}/v1`, local: true };
  const ran = [];
  const tools = [{ type: 'function', function: { name: 'run_command', description: 'cmd', parameters: { type: 'object', properties: {} } } }];
  const ask = (fullControl) => llm.chat('testfull', {}, {
    model: 'm', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'напиши в цмд удалить microsoft edge' }], tools, fullControl,
    runTool: async (name, args) => { ran.push([name, args.admin]); return { ok: true }; },
  }, () => {}, new AbortController().signal);
  await ask(true);
  assert.deepEqual(ran, [['run_command', true]]);
  assert.match(bodies[1].messages.at(-1).content, /FULL CONTROL/);
  bodies.length = 0;
  ran.length = 0;
  await ask(false);
  server.close();
  assert.equal(ran.length, 0, 'without full control a refusal stands');
});

test('a call written as a plain line ("Opensettings page: notifications") is still a call', () => {
  const tools = ['open_app', 'open_settings', 'set_volume', 'run_command'];
  let r = llm.written('Сейчас открою!\nOpensettings page: notifications', tools);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].name, 'open_settings');
  assert.deepEqual(JSON.parse(r.calls[0].arguments), { page: 'notifications' });
  assert.equal(r.text, 'Сейчас открою!');
  r = llm.written('open_app(name: cmd)', tools);
  assert.deepEqual([r.calls[0].name, JSON.parse(r.calls[0].arguments)], ['open_app', { name: 'cmd' }]);
  r = llm.written('**Set_volume** level: 40', tools);
  assert.equal(r.calls[0]?.name, 'set_volume');
  // ordinary words are not calls
  assert.equal(llm.written('Opening settings now', tools).calls.length, 0);
  assert.equal(llm.written('Готово: открыла настройки.', tools).calls.length, 0);
  assert.equal(llm.written('Note: this is fine', tools).calls.length, 0);
});

test('an English answer to a Russian message is caught; Russian or code is not', () => {
  const ru = [{ role: 'user', content: 'открой настройки уведомлений\n\n(Note for you, never repeat it: It\'s Monday.)' }];
  assert.equal(llm.wrongLanguage(ru, 'Sure! Opening the notification settings for you.'), true);
  assert.equal(llm.wrongLanguage(ru, 'Открываю! Settings уже тут.'), false);
  assert.equal(llm.wrongLanguage(ru, 'ok'), false);
  assert.equal(llm.wrongLanguage([{ role: 'user', content: 'open settings' }], 'Opening the settings now.'), false);
});
