const assert = require('node:assert/strict');
const test = require('node:test');
const llm = require('../src/main/llm');

test('short internet check calls the real diagnostic and records completion without asking the model', async () => {
  const calls = [];
  let spoken = '';
  const result = await llm.chat('custom', { customUrl: 'http://127.0.0.1:9/v1', apiKeys: {} }, {
    model: 'unused', messages: [{ role: 'system', content: 'Test' }, { role: 'user', content: 'проверь интернет' }],
    tools: [
      { type: 'function', function: { name: 'diagnose_pc' } },
      { type: 'function', function: { name: 'finish_task' } },
    ],
    runTool: async (name, args) => {
      calls.push({ name, args });
      return name === 'diagnose_pc'
        ? { ok: true, network: { ip: '192.0.2.4', gateway: '192.0.2.1', internet_ping: true, dns_works: true }, agentStep: 1 }
        : { ok: true };
    },
    singleTask: true, requireFinish: true,
  }, piece => { spoken += piece; }, new AbortController().signal);
  assert.deepEqual(calls.map(call => call.name), ['diagnose_pc', 'finish_task']);
  assert.equal(calls[0].args.area, 'network');
  assert.deepEqual(calls[1].args.verifiedBy, [1]);
  assert.match(spoken, /DNS работает/);
  assert.match(result, /DNS работает/);
});
