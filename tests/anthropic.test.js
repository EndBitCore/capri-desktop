'use strict';
// Claude API (an Anthropic key): every call carries x-api-key and anthropic-version, or Anthropic says
// "anthropic-version: header is required".
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-anth-'));
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { app: { getPath: () => process.env.LOCALAPPDATA, isPackaged: false }, safeStorage: { isEncryptionAvailable: () => false } };
  return load.call(this, request, ...rest);
};
const llm = require('../src/main/llm');

test('models and chat send the Anthropic headers', async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url, headers: req.headers });
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (!req.headers['anthropic-version']) { res.writeHead(400); return res.end('{"error":{"message":"anthropic-version: header is required"}}'); }
      if (req.url.endsWith('/models')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ data: [{ id: 'claude-x', type: 'model' }] })); }
      assert.equal(JSON.parse(body).max_tokens, 2048);
      res.setHeader('content-type', 'text/event-stream');
      res.end('data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm.PROVIDERS.anthropic.url = `http://127.0.0.1:${server.address().port}/v1`;
  const cfg = { provider: 'anthropic', apiKeys: { anthropic: 'sk-ant-test' }, chatModel: 'claude-x' };
  assert.deepEqual(await llm.models('anthropic', cfg), ['claude-x']);
  let text = '';
  await llm.chat('anthropic', cfg, { model: 'claude-x', messages: [{ role: 'user', content: 'hey' }] }, (d) => { text += d; });
  assert.equal(text, 'hi');
  server.close();
  assert.ok(seen.length >= 2);
  for (const s of seen) {
    assert.equal(s.headers['x-api-key'], 'sk-ant-test');
    assert.equal(s.headers['anthropic-version'], '2023-06-01');
  }
});
