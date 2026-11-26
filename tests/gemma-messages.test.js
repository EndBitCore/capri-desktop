'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {gemmaMessages} = require('../src/main/gemma-messages');
test('Gemma separates consecutive user messages without losing image', () => {
  const image = {type:'image_url', image_url:{url:'data:image/jpeg;base64,123'}};
  const result = gemmaMessages([{role:'system',content:'rules'},{role:'assistant',content:'old greeting'},{role:'user',content:'old request'},{role:'user',content:[{type:'text',text:'look'},image]}]);
  assert.deepEqual(result.map(m=>m.role), ['system','user','assistant','user']);
  assert.deepEqual(result[3].content.at(-1),image);
  assert.equal(result[1].content,'old request');
  assert.equal(result[3].content[0].text,'look');
  assert.match(result[2].content,/interrupted/);
});
test('native tool calls are not rewritten', () => {
  const turns=[{role:'assistant',tool_calls:[{id:'1'}]},{role:'tool',content:'ok'}];
  assert.equal(gemmaMessages(turns),turns);
});

 test('an unanswered recipe request never becomes part of a new VPN query',()=>{
  const turns=gemmaMessages([{role:'user',content:'найди рецепт торта'},{role:'user',content:'надо впн скачать'}]);
  assert.equal(turns.at(-1).content,'надо впн скачать');assert.equal(turns[0].content,'найди рецепт торта');assert.equal(turns.length,3);
  const {searchQuery}=require('../src/main/dialogue-context');assert.equal(searchQuery(turns.at(-1).content,turns),'надо впн скачать');
 });
