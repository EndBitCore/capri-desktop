'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { estimate, boundContext, checkConversation } = require('../src/main/request-budget');

test('ordinary conversation does not make an extra review call unless explicitly enabled', () => {
  for (const provider of ['capri', 'openai', 'custom', 'ollama']) {
    assert.equal(checkConversation({ provider }), false);
    assert.equal(checkConversation({ provider, talkCheck: false }), false);
    assert.equal(checkConversation({ provider, talkCheck: true }), true);
  }
  assert.equal(checkConversation({ provider: 'claude', talkCheck: true }), false);
});

test('API budget removes whole old exchanges and accounts for tool descriptions', () => {
  const messages = [{ role: 'system', content: 'Identity and persistent memory' }];
  for (let i = 0; i < 20; i++) messages.push({ role: 'user', content: 'вопрос '.repeat(80) }, { role: 'assistant', content: 'ответ '.repeat(80) });
  const latest = { role: 'user', content: 'Сделай ровно это. [[feel: angry]]' };
  messages.push(latest);
  const before = JSON.stringify(messages);
  const tools = [{ description: 'tool '.repeat(80) }];
  const limited = boundContext(messages, tools, 1000);
  assert.ok(limited.removed > 0);
  assert.ok(limited.estimatedTokens <= 1000);
  assert.equal(limited.messages[0], messages[0]);
  assert.equal(limited.messages[1].role, 'user');
  assert.equal(limited.messages.at(-1), latest);
  assert.equal(JSON.stringify(messages), before);
  assert.ok(estimate(messages, tools) > estimate(messages));
});

test('a long explicit current request or attachment is never silently truncated', () => {
  const content = [{ type: 'text', text: 'important '.repeat(2000) }, { type: 'image_url', image_url: { url: 'image' } }];
  const messages = [{ role: 'system', content: 'role' }, { role: 'user', content }];
  const result = boundContext(messages, [], 100);
  assert.equal(result.messages.at(-1).content, content);
  assert.ok(result.estimatedTokens > 100);
});

test('context recovery compacts tool prose while preserving execution schemas and the current request', () => {
 const {compactTools}=require('../src/main/request-budget');
 const tools=[{type:'function',function:{name:'delete_file',description:'Read the exact target. '+ 'explanation '.repeat(200)+' Ask for confirmation.',parameters:{type:'object',required:['path'],properties:{path:{type:'string'},confirmed:{type:'boolean'}}}}}];
 const before=JSON.stringify(tools);const compacted=compactTools(tools);
 assert.equal(compacted[0].function.name,'delete_file');
 assert.deepEqual(compacted[0].function.parameters,tools[0].function.parameters);
 assert.ok(estimate([],compacted)<estimate([],tools));assert.equal(JSON.stringify(tools),before);
 const fs=require('node:fs'),vm=require('node:vm');const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');
 const start=source.indexOf('function cutText('),end=source.indexOf('// (v100)',start);
 const shrink=vm.runInNewContext(source.slice(start,end)+';shrinkMessages');
 const latest={role:'user',content:'Удали только C:/Temp/example.txt, сохрани остальные файлы. '+ 'условие '.repeat(500)};
 const result=shrink([{role:'system',content:'Rules'},{role:'user',content:'old'},{role:'assistant',content:'old'},latest],3);
 assert.equal(result.at(-1),latest);
});
