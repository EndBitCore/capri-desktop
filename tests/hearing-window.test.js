'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('heard search excludes speech outside requested minutes across UTC and local dates', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/main/main.js'), 'utf8');
  const method = source.slice(source.indexOf('  search(query ='), source.indexOf('\n  clear()', source.indexOf('  search(query =')));
  const log = vm.runInNewContext('({' + method + '})', { Date });
  log.day = at => new Date(at).toISOString().slice(0, 10);
  const entry = (at, text) => ({ day: log.day(at), line: '[' + new Date(at).toLocaleTimeString('ru-RU', {hour12:false}) + '] ' + text });
  log.lines = () => [entry(Date.now() - 7200000, 'old speech'), entry(Date.now() - 60000, 'recent speech')];
  const result = Array.from(log.search('', .25));
  assert.equal(result.length, 1);
  assert.match(result[0], /recent speech/);
  assert.equal(log.search('old', .25).length, 0);
});
