'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const llm = require('../src/main/llm');
const ollama = require('../src/main/ollama');

const user = { role: 'user', content: 'Проверь данные' };
const frame = (delta, reason = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: reason }] })}\r\n\r\n`;
const done = 'data: [DONE]';
const tool = { type: 'function', function: { name: 'read_file', parameters: { type: 'object', required: ['path'] } } };
const nativeCall = (args) => frame({ tool_calls: [{ index: 0, id: 'one', function: { name: 'read_file', arguments: args } }] });
const configure = { customUrl: 'http://127.0.0.1:1234/v1' };

test('DeepSeek keeps reasoning across tool rounds and basic chat disables thinking', async t => {
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    const body = JSON.parse(request.body);
    bodies.push(body);
    return stream(bodies.length === 1
      ? frame({ reasoning_content: 'tool reasoning' }) + nativeCall('{"path":"sample.txt"}') + done
      : frame({ content: 'Проверено.' }, 'stop') + done);
  });
  await llm.chat('deepseek', { apiKeys: { deepseek: 'fixture' } }, {
    model: 'deepseek-flash', messages: [user], tools: [tool],
    runTool: async () => ({ ok: true }), singleTask: true,
  }, () => {});
  assert.deepEqual(bodies[0].thinking, { type: 'disabled' });
  assert.equal(bodies[1].messages.find(message => message.tool_calls)?.reasoning_content, 'tool reasoning');
});

test('DeepSeek Flash uses server search and reuses an identical search within the task', async t => {
  const bodies = [];
  const search = { type: 'function', function: { name: 'search_internet', parameters: { type: 'object', required: ['query'] } } };
  const searchCall = frame({ tool_calls: [{ index: 0, id: 'search', function: { name: 'search_internet', arguments: '{"query":"weather"}' } }] }) + done;
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    const body = JSON.parse(request.body);
    bodies.push(body);
    if (body.tools?.[0]?.type === 'deepseek_web_search') {
      return stream(frame({ content: 'Source result', annotations: [{ url_citation: { url: 'https://example.com/weather', title: 'Weather' } }] }, 'stop') + done);
    }
    return stream(bodies.length < 4 ? searchCall : frame({ content: 'Ответ.' }, 'stop') + done);
  });
  const run = t.mock.fn();
  await llm.chat('deepseek', { apiKeys: { deepseek: 'fixture' } }, {
    model: 'deepseek-flash', messages: [{ role: 'user', content: 'Какая погода?' }],
    tools: [search], runTool: run, singleTask: true,
  }, () => {});
  assert.equal(run.mock.callCount(), 0);
  assert.equal(bodies.filter(body => body.tools?.[0]?.type === 'deepseek_web_search').length, 1);
  assert.ok(bodies.at(-1).messages.some(message => message.role === 'tool' && message.content.includes('https://example.com/weather')));
});

function stream(text) {
  const bytes = Buffer.from(text);
  const cut = Math.max(1, bytes.findIndex(byte => byte >= 128) + 1);
  return new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.subarray(0, cut));
      controller.enqueue(bytes.subarray(cut));
      controller.close();
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
}

test('model responses handle split UTF-8, an unterminated SSE marker and JSON replies', async t => {
  const pieces = [];
  const fetch = t.mock.method(globalThis, 'fetch', async () => stream(frame({ content: 'Привет' }) + done));
  const request = { model: 'fixture', messages: [user] };
  assert.equal(await llm.chat('custom', configure, request, piece => pieces.push(piece)), 'Привет');
  assert.deepEqual(pieces, ['Привет']);
  fetch.mock.mockImplementation(async () => Response.json({ choices: [{ message: { content: 'Ответ JSON' } }] }));
  assert.equal(await llm.chat('custom', configure, request, () => {}), 'Ответ JSON');
});

test('Ollama accepts a final NDJSON record without a newline', async t => {
  const payload = JSON.stringify({ message: { content: 'Привет' }, done: true });
  t.mock.method(globalThis, 'fetch', async () => stream(payload));
  assert.equal(await ollama.chat({ model: 'fixture', messages: [user] }, () => {}), 'Привет');
});

test('a disconnected stream cannot execute a tool call', async t => {
  t.mock.method(globalThis, 'fetch', async () => stream(nativeCall('{"path":"sample.txt"}')));
  const executed = t.mock.fn();
  await assert.rejects(llm.chat('custom', configure, {
    model: 'fixture', messages: [user], tools: [tool], runTool: executed, singleTask: true,
  }, () => {}), /прервался/);
  assert.equal(executed.mock.callCount(), 0);
});

test('the agent reports invalid arguments and retains a multimodal request on the next round', async t => {
  const image = { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } };
  const replies = [nativeCall('{"path":') + done, nativeCall('{"path":"sample.txt"}') + done];
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    bodies.push(JSON.parse(request.body));
    return stream(replies.shift());
  });
  const executed = t.mock.fn(async () => ({ ok: true }));
  const answer = await llm.chat('custom', configure, {
    model: 'fixture', messages: [{ ...user, content: [{ type: 'text', text: user.content }, image] }],
    tools: [tool], runTool: executed, maxSteps: 3, requireFinish: true, singleTask: true,
    stateNote: () => 'Task state',
    finish: ran => ran.some(item => item.result.ok) ? 'Проверено' : null,
  }, () => {});
  assert.equal(answer, 'Проверено');
  assert.equal(executed.mock.callCount(), 1);
  assert.deepEqual(executed.mock.calls[0].arguments, ['read_file', { path: 'sample.txt' }]);
  assert.deepEqual(bodies[0].messages[0].content[1], image);
  assert.match(bodies[1].messages.find(message => message.role === 'tool').content, /Некорректные аргументы/);
});

test('a provider error after a tool call ends the request without replaying the task', async t => {
  const source = fs.readFileSync(require.resolve('../src/main/main'), 'utf8');
  const start = source.indexOf('async function chatWithFallback(');
  const end = source.indexOf('\n// She looks at your screen', start);
  const runTool = t.mock.fn(async () => ({ ok: true }));
  const chat = t.mock.fn(async (_provider, _cfg, request) => {
    await request.runTool('read_file', { path: 'sample.txt' });
    throw Object.assign(new Error('provider is busy'), { code: 'busy' });
  });
  const context = vm.createContext({
    llm: { chat, textOf: llm.textOf },
    mainframe: {chat() {}},
    fitToWindow: (_cfg, messages) => messages,
    pickModel: () => 'first',
    chatModels: ['first', 'second'],
    llmConfig: cfg => cfg,
    SCREEN_WORDS: /screen/,
    thoughts: { add() {} },
    delay: async () => assert.fail('Unexpected retry'),
    require: name => require(`../src/main/${name}`),
  });
  const run = vm.runInContext(`(${source.slice(start, end).trim()})`, context);
  await assert.rejects(run({ provider: 'custom' }, [user], () => {}, new AbortController().signal, () => false, {
    tools: [tool], runTool,
  }), /provider is busy/);
  assert.equal(chat.mock.callCount(), 1);
  assert.equal(runTool.mock.callCount(), 1);
});

test('context overflow retries with compact tool schemas without executing or replaying an action', async t => {
 const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');
 const start=source.indexOf('async function chatWithFallback('),end=source.indexOf('\n// She looks at your screen',start);
 const calls=[];const tools=[{type:'function',function:{name:'delete_file',description:'Target and consent. '+ 'detail '.repeat(400)+' Require confirmation.',parameters:{type:'object',required:['path'],properties:{path:{type:'string'}}}}}];
 const chat=async(_provider,_cfg,request)=>{calls.push(request);if(calls.length===1)throw Error('maximum context length exceeded');return 'Уточни путь.';};
 const context=vm.createContext({mainframe:{chat(){}},llm:{chat,textOf:llm.textOf},fitToWindow:(_cfg,m)=>m,pickModel:()=> 'fixture',chatModels:[],llmConfig:c=>c,SCREEN_WORDS:/screen/,OVERFLOW:/maximum context/,shrinkMessages:m=>m,thoughts:{add(){}},require:name=>require('../src/main/'+name),withoutPictures:m=>m});
 const run=vm.runInContext('('+source.slice(start,end).trim()+')',context);
 assert.equal(await run({provider:'custom'},[user],()=>{},new AbortController().signal,()=>false,{tools,runTool:()=>assert.fail('Unexpected deletion')}),'Уточни путь.');
 assert.equal(calls.length,2);assert.ok(JSON.stringify(calls[1].tools).length<JSON.stringify(calls[0].tools).length);
 assert.deepEqual(calls[1].tools[0].function.parameters,tools[0].function.parameters);assert.equal(calls[1].messages.at(-1),user);
});
