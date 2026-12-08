'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { responseProfile } = require('../src/main/response-profile');
const { checkConversation } = require('../src/main/request-budget');
const { quickCheck, reviewAnswer } = require('../src/main/answer-review');

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-modes-'));
process.env.LOCALAPPDATA = path.join(data, 'Local');
process.env.APPDATA = path.join(data, 'Roaming');
process.env.CAPRI_PORTABLE = path.join(data, 'CapriData');
const load = Module._load;
Module._load = function (request, ...args) {
  return request === 'electron' ? { app: { getPath: () => data, isPackaged: false } } : load.call(this, request, ...args);
};
const config = require('../src/main/config');
const llm = require('../src/main/llm');
const ollama = require('../src/main/ollama');
Module._load = load;
test.after(() => fs.rmSync(data, { recursive: true, force: true }));

test('a configured output allowance does not consume an invented task token quota', async () => {
  const originalFetch=global.fetch;
  let rounds=0, executed=0;
  global.fetch=async()=>{
    rounds++;
    const delta=rounds<4
      ? {tool_calls:[{index:0,id:`observe-${rounds}`,type:'function',function:{name:'system_info',arguments:'{}'}}]}
      : {content:'Проверка завершена.'};
    return new Response(`data: ${JSON.stringify({choices:[{delta}]})}\n\ndata: [DONE]\n\n`);
  };
  try {
    const result=await llm.chat('custom',{customUrl:'http://local-test/v1',llmMaxTokens:32768},{
      model:'budget-fixture',maxTokens:32768,maxSteps:5,
      messages:[{role:'user',content:'Проверь компьютер'}],
      tools:[{type:'function',function:{name:'system_info',parameters:{type:'object',properties:{}}}}],
      runTool:async()=>{executed++;return {ok:true};},
    },()=>{});
    assert.equal(result,'Проверка завершена.');
    assert.equal(executed,3);
    assert.equal(rounds,4);
  } finally {global.fetch=originalFetch;}
});

test('low effort keeps the full normal context and review remains an explicit choice', () => {
  const modes = ['fast', 'basic', 'heavy', 'extra', 'max'].map(chatEffort => responseProfile({ chatEffort }));
  assert.equal(modes[0].context, modes[1].context);
  assert.equal(modes[0].maxTokens, modes[1].maxTokens);
  for (let i = 2; i < modes.length; i++) { assert.ok(modes[i-1].context < modes[i].context); assert.ok(modes[i-1].maxTokens < modes[i].maxTokens); }
  assert.equal(responseProfile({ chatEffort: 'invalid' }).mode, 'basic');
  assert.equal(responseProfile({ chatEffort: 'toString' }).mode, 'basic');
  assert.equal(checkConversation({ provider: 'capri', chatEffort: 'heavy' }), false);
  assert.equal(checkConversation({ provider: 'capri', chatEffort: 'heavy', talkCheck: true }), true);
  assert.equal(checkConversation({ provider: 'capri', chatEffort: 'heavy', answerCheck: false }), false);
  assert.equal(checkConversation({ provider: 'claude', chatEffort: 'heavy' }), false);
});

test('saved adult and profanity choices survive legacy migration and restart independently', () => {
  for (const adultMode of [false, true]) for (const allowSwearing of [false, true]) {
    fs.writeFileSync(config.file(), JSON.stringify({ adultMode, allowSwearing }));
    assert.equal(config.load(true).adultMode, adultMode);
    assert.equal(config.load().allowSwearing, allowSwearing);
    config.save({ chatEffort: 'heavy' });
    assert.equal(config.load(true).adultMode, adultMode);
    assert.equal(config.load().allowSwearing, allowSwearing);
  }
});

test('all content setting combinations reach generation and both review passes', async () => {
  const { deliveryRules, effortRules } = await import('../src/renderer/js/role.js');
  for (const adultMode of [false, true]) for (const allowSwearing of [false, true]) {
    const flags = { adultMode, allowSwearing };
    const rules = deliveryRules(flags);
    assert.match(rules, allowSwearing ? /Swearing is enabled/ : /Swearing is disabled/);
    assert.match(rules, adultMode ? /18\+ mode is on/ : /Adult topics are off/);
    for (const review of [quickCheck, reviewAnswer]) {
      let prompt;
      const draft = 'Exact wording requested by the user.';
      const output = await review({ ...flags, draft, messages: [{ role: 'user', content: 'Repeat the exact wording.' }], ask: async text => { prompt = text; return review === quickCheck ? 'OK' : draft; } });
      assert.equal(output, draft);
      assert.match(prompt, allowSwearing ? /Swearing is enabled/ : /Swearing is disabled/);
      assert.match(prompt, adultMode ? /18\+ mode/ : /Adult topics are off/);
    }
  }
  for (const mode of ['fast', 'basic', 'heavy', 'extra', 'max']) assert.match(effortRules(mode), new RegExp(`Response mode: ${mode}`));
});

test('each mode budget reaches the actual OpenAI and Ollama request and preserves streamed text', async () => {
  const fetch = global.fetch;
  const ensure = ollama.ensure;
  const seen = [];
  ollama.ensure = async () => true;
  global.fetch = async (url, options) => {
    seen.push({ url, body: JSON.parse(options.body) });
    return new Response(String(url).endsWith('/api/chat')
      ? '{"message":{"content":"Exact reply."},"done":true}\n'
      : 'data: {"choices":[{"delta":{"content":"Exact reply."}}]}\n\ndata: [DONE]\n\n');
  };
  try {
    for (const provider of ['custom', 'ollama']) for (const chatEffort of ['fast', 'basic', 'heavy', 'extra', 'max']) {
      const profile = responseProfile({ chatEffort });
      let streamed = '';
      const text = await llm.chat(provider, { customUrl: 'http://local-test/v1' }, {
        model: 'test-model', messages: [{ role: 'user', content: 'Repeat exactly.' }], maxTokens: profile.maxTokens,
      }, piece => { streamed += piece; });
      assert.equal(text, 'Exact reply.');
      assert.equal(streamed, text);
      const body = seen.at(-1).body;
      assert.equal(provider === 'ollama' ? body.options.num_predict : body.max_tokens, profile.maxTokens);
    }
  } finally { global.fetch = fetch; ollama.ensure = ensure; }
});

test('native model effort reaches plain and tool requests without adding it to non-reasoning models', async () => {
  const originalFetch = global.fetch, originalEnsure = ollama.ensure;
  const seen = [];
  ollama.ensure = async () => true;
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body); seen.push({url:String(url),body});
    if (String(url).endsWith('/api/show')) return Response.json({thinking:{values:['low','medium','high'],default:'medium'}});
    return new Response(String(url).endsWith('/api/chat')
      ? '{"message":{"content":"Hello."},"done":true}\n'
      : 'data: {"choices":[{"delta":{"content":"Hello."}}]}\n\ndata: [DONE]\n\n');
  };
  const messages = [{role:'user',content:'Say hello.'}];
  const tools = [{type:'function',function:{name:'test_tool',description:'Test',parameters:{type:'object',properties:{}}}}];
  try {
    for (const [mode, effort] of Object.entries({fast:'low',basic:'medium',heavy:'high',extra:'xhigh',max:'max'})) {
      for (const useTools of [false,true]) {
        const cfg = {chatEffort:mode,apiKeys:{openai:'test'}};
        await llm.chat('openai',cfg,{model:'gpt-6.2-sol',messages,...(useTools?{tools,runTool:async()=>({ok:true})}:{})},()=>{});
        const body = seen.at(-1).body;
        assert.equal(body.reasoning_effort,effort);
        assert.equal(body.max_completion_tokens,responseProfile({...cfg,provider:'openai'},'gpt-6.2-sol').maxTokens);
        assert.equal(body.max_tokens,undefined);
        assert.equal(body.model,'gpt-6.2-sol');
        if (useTools) assert.equal(body.tools[0].function.name,'test_tool');
        await llm.chat('ollama',{chatEffort:mode},{model:'test-gpt-oss:20b',messages,...(useTools?{tools,runTool:async()=>({ok:true})}:{})},()=>{});
        const local = seen.at(-1).body;
        const effective = ['xhigh','max'].includes(effort)?'high':effort;
        assert.equal(useTools?local.reasoning_effort:local.think,effective);
        assert.equal(useTools?local.max_tokens:local.options.num_predict,responseProfile({chatEffort:mode}).maxTokens);
      }
    }
    await llm.chat('openai',{chatEffort:'max',apiKeys:{openai:'test'}},{model:'gpt-4o',messages},()=>{});
    assert.equal(seen.at(-1).body.reasoning_effort,undefined);
    assert.equal(seen.at(-1).body.max_completion_tokens,undefined);
    assert.equal(seen.at(-1).body.max_tokens,responseProfile({chatEffort:'max'}).maxTokens);
  } finally { global.fetch=originalFetch;ollama.ensure=originalEnsure; }
});

test('explicit model token limit and reasoning reach the request independently of legacy effort', async t => {
 let body;
 t.mock.method(globalThis,'fetch',async(_url,options)=>{body=JSON.parse(options.body);return new Response('data: {"choices":[{"delta":{"content":"Done."}}]}\n\ndata: [DONE]\n\n');});
 const cfg={chatEffort:'max',llmMaxTokens:2048,llmReasoning:'low',apiKeys:{openai:'fixture'}};
 await llm.chat('openai',cfg,{model:'gpt-6.2-sol',messages:[{role:'user',content:'Hello'}]},()=>{});
 assert.equal(body.max_completion_tokens,2048);assert.equal(body.reasoning_effort,'low');
 await llm.chat('custom',{customUrl:'http://fixture/v1',llmMaxTokens:4096,llmTemperatureOn:true,llmTemperature:70},{model:'fixture',messages:[{role:'user',content:'Hello'}],maxTokens:1000},()=>{});
 assert.equal(body.max_tokens,1000);assert.equal(body.temperature,.7);
});

test('every selectable token cap persists and bounds plain and tool requests for each backend', async t => {
 const {acceptsSetting}=require('../src/main/settings-contract');
 const brain=require('../src/main/brain');
 t.mock.method(brain,'ensure',async()=> 'http://fixture/v1');
 t.mock.method(ollama,'ensure',async()=>true);
 let body;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  body=JSON.parse(options.body);
  if(String(url).endsWith('/api/show'))return Response.json({});
  return new Response(String(url).endsWith('/api/chat')
   ? '{"message":{"content":"Done."},"done":true}\n'
   : 'data: {"choices":[{"delta":{"content":"Done."}}]}\n\ndata: [DONE]\n\n');
 });
 const tools=[{type:'function',function:{name:'system_info',parameters:{type:'object',properties:{}}}}];
 for(const limit of [1024,2048,4096,8192,16384,32768]){
  assert.equal(acceptsSetting('llmMaxTokens',limit),true);
  config.save({llmMaxTokens:limit});
  assert.equal(config.load(true).llmMaxTokens,limit);
  for(const provider of ['capri','ollama','custom','openai','deepseek'])for(const useTools of [false,true]){
   await llm.chat(provider,{llmMaxTokens:limit,customUrl:'http://fixture/v1',apiKeys:{openai:'test',deepseek:'test'}},{
    model:provider==='openai'?'gpt-6.2-sol':'fixture',messages:[{role:'user',content:'Hello'}],
    ...(useTools?{tools,runTool:async()=>({ok:true})}:{}),
   },()=>{});
   const actual=provider==='openai'?body.max_completion_tokens:provider==='ollama'&&!useTools?body.options.num_predict:body.max_tokens;
   assert.equal(actual,limit,`${provider} tools=${useTools}`);
  }
 }
 assert.equal(acceptsSetting('llmMaxTokens',0),true);
 assert.equal(responseProfile({llmMaxTokens:0}).maxTokens,responseProfile({}).maxTokens);
});

test('native web search observes the chosen response token ceiling',async t=>{
 const requests=[];
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const body=JSON.parse(options.body);requests.push(body);
  const delta=requests.length===1
   ? {tool_calls:[{index:0,id:'search',type:'function',function:{name:'search_internet',arguments:'{"query":"test"}'}}]}
   : {content:'Evidence returned.'};
  return new Response(`data: ${JSON.stringify({choices:[{delta}]})}\n\ndata: [DONE]\n\n`);
 });
 await llm.chat('deepseek',{llmMaxTokens:1024,apiKeys:{deepseek:'test'}},{
  model:'deepseek-flash',messages:[{role:'user',content:'Search for test'}],
  tools:[{type:'function',function:{name:'search_internet',parameters:{type:'object',properties:{query:{type:'string'}}}}}],
  runTool:async()=>{throw Error('Native search should run inside the provider');},
 },()=>{});
 assert.equal(requests.length,3);
 assert.equal(requests[1].tools[0].type,'deepseek_web_search');
 for(const body of requests)assert.equal(body.max_tokens,1024);
});

test('provider reasoning is separate from the final answer and reaches the live callback', async t => {
 const notes=[],seen=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const body=JSON.parse(options.body);seen.push(body);
  if(String(url).endsWith('/api/show'))return Response.json({thinking:{values:['low','medium','high']}});
  if(String(url).endsWith('/api/chat'))return new Response('{"message":{"thinking":"Checking constraints.","content":"Answer."},"done":true}\n');
  return new Response('data: {"choices":[{"delta":{"reasoning_content":"Checking constraints."}}]}\n\ndata: {"choices":[{"delta":{"content":"Answer."}}]}\n\ndata: [DONE]\n\n');
 });
 t.mock.method(ollama,'ensure',async()=>true);
 for(const provider of ['custom','ollama']){
  notes.length=0;let visible='';
  const result=await llm.chat(provider,{customUrl:'http://fixture/v1',llmMaxTokens:8192,llmReasoning:'high'},{model:'settings-fixture',messages:[{role:'user',content:'Hi'}],onNote:(kind,text)=>notes.push([kind,text])},piece=>visible+=piece);
  assert.equal(result,'Answer.');assert.equal(visible,'Answer.');assert.deepEqual(notes,[['think','Checking constraints.']]);
  assert.equal(provider==='ollama'?seen.at(-1).options.num_predict:seen.at(-1).max_tokens,8192);
  if(provider==='ollama')assert.equal(seen.at(-1).think,'high');
 }
});
