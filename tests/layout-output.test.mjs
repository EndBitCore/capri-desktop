import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const {wrongLayout} = await import('data:text/javascript;base64,' + fs.readFileSync(new URL('../src/renderer/js/layout.js', import.meta.url)).toString('base64'));
test('short affection phrase is corrected despite punctuation keys', () => {
  assert.deepEqual(wrongLayout('z nt,z k.,k.'), {text:'я тебя люблю', to:'ru'});
});
test('English, code and web addresses stay unchanged', () => {
  for (const text of ['hello world', 'I love you', 'https://example.com', 'const x = 1']) assert.equal(wrongLayout(text), null);
});
