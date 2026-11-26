const { test } = require('node:test');
const assert = require('node:assert/strict');
const {responseProfile} = require('../src/main/response-profile');
const {acceptsSetting} = require('../src/main/settings-contract');
test('all five deck levels have increasing real response budgets', () => {
 let previous=0;
 for (const chatEffort of ['fast','basic','heavy','extra','max']) {
  assert.equal(acceptsSetting('chatEffort',chatEffort),true);
  const p=responseProfile({chatEffort}); assert.ok(p.maxTokens>previous); previous=p.maxTokens;
 }
 assert.equal(acceptsSetting('chatEffort','invalid'),false);
});
