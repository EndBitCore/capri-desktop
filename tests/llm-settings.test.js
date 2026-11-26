'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {sampling,withRole} = require('../src/main/llm-settings');
const {acceptsSetting} = require('../src/main/settings-contract');
test('disabled generation settings send no overrides and preserve messages',()=>{
  assert.deepEqual(sampling({llmTemperature:150,llmRepeatPenalty:100}),{});
  const messages=[{role:'system',content:'base'},{role:'user',content:'hello'}];
  assert.equal(withRole(messages,{llmRole:'saved'}),messages);
  const updated=withRole(messages,{llmRoleOn:true,llmRole:'Be lively'});
  assert.match(updated[0].content,/Be lively/);
  assert.equal(messages[0].content,'base');
  assert.equal(updated[1],messages[1]);
});
test('sampling maps sliders and respects provider limits',()=>{
  const cfg={llmTemperatureOn:true,llmTemperature:150,llmRepeatOn:true,llmRepeatPenalty:35};
  assert.deepEqual(sampling(cfg,'openai'),{temperature:1.5,frequency_penalty:.35});
  assert.deepEqual(sampling(cfg,'anthropic'),{temperature:1});
  assert.deepEqual(sampling({...cfg,llmTemperatureOn:false},'openai'),{frequency_penalty:.35});
  assert.ok(acceptsSetting('llmTemperature',0));
  assert.ok(acceptsSetting('llmRepeatPenalty',200));
  assert.ok(!acceptsSetting('llmTemperature',201));
  assert.ok(!acceptsSetting('llmRepeatPenalty',NaN));
  assert.ok(acceptsSetting('llmRoleOn',false));
});
