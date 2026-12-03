'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-log-'));
const legacy = path.join(root, 'legacy');
fs.mkdirSync(path.join(legacy, 'thoughts'), { recursive: true });
fs.writeFileSync(path.join(legacy, 'thoughts/2024-01-01.txt'), '[12:00:00] YOU: Старый разговор\n');
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === 'electron') return { app: { getPath: () => legacy } };
  if (name === './memory' && args[0]?.filename?.endsWith('thoughts.js')) return { dir: () => path.join(root, 'memory'), recall: () => [] };
  return load.call(this, name, ...args);
};
const thoughts = require('../src/main/thoughts');
Module._load = load;
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
test('legacy text logs remain readable while new logs use JSONL and old diagnostics expire', () => {
  const old = path.join(thoughts.dir(), '2024-01-01.txt');
  assert.ok(fs.existsSync(old));
  assert.ok(fs.existsSync(path.join(legacy, 'thoughts/2024-01-01.txt')));
  thoughts.tidy(); assert.equal(fs.existsSync(old), false);
});
test('JSONL preserves full log text and the complete draft without a duplicate text file', () => {
  const long = 'полный ответ '.repeat(1000);
  thoughts.add('result', long);
  thoughts.liveStart(); thoughts.liveText(long); thoughts.liveText(' КОНЕЦ'); thoughts.liveEnd();
  const file = thoughts.file();
  assert.equal(path.extname(file), '.jsonl');
  const records = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(records.find(x => x.kind === 'result').text, long);
  assert.equal(records.find(x => x.kind === 'think').text, long + ' КОНЕЦ');
  assert.equal(fs.existsSync(file.replace(/\.jsonl$/, '.txt')), false);
});
