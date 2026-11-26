// (v82) Her answers' marks read into blocks (md.js): code, lists, bold, and nothing that could run
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, inline } from '../src/renderer/js/md.js';

test('a fenced block is code, with its language, and stays code while still being written', () => {
  const b = parse('Вот:\n```python\ndef f(n):\n    return n * 2\n```\nГотово.');
  assert.deepEqual(b.map((x) => x.type), ['p', 'code', 'p']);
  assert.equal(b[1].lang, 'python');
  assert.equal(b[1].text, 'def f(n):\n    return n * 2');
  assert.equal(b[1].open, false);
  const live = parse('```js\nconst a = 1;');
  assert.equal(live[0].type, 'code');
  assert.equal(live[0].open, true);
});

test('lists: bullets together, numbers keep their start, a blank line ends one', () => {
  const b = parse('- раз\n- два\n\n3. три\n4. четыре');
  assert.equal(b.length, 2);
  assert.deepEqual([b[0].ordered, b[0].items.length], [false, 2]);
  assert.deepEqual([b[1].ordered, b[1].start, b[1].items.length], [true, 3, 2]);
});

test('bold, italic, code and links in a line; maths and paths are left alone', () => {
  assert.deepEqual(inline('**важно** и `x = 1`').map((p) => p.t), ['b', 'text', 'code']);
  assert.deepEqual(inline('это *очень* так').map((p) => p.t), ['text', 'i', 'text']);
  assert.deepEqual(inline('2*3*4 = 24').map((p) => p.t), ['text']);
  assert.deepEqual(inline('C:\\Users\\*.txt').map((p) => p.t), ['text']);
  const link = inline('см. https://example.com/a?b=1.');
  assert.deepEqual(link.map((p) => [p.t, p.v]), [['text', 'см. '], ['link', 'https://example.com/a?b=1'], ['text', '.']]);
});

test('markup in her answer is only ever text', () => {
  const b = parse('<img src=x onerror=alert(1)> и <script>x</script>');
  assert.equal(b[0].type, 'p');
  assert.equal(b[0].lines[0][0].v, '<img src=x onerror=alert(1)> и <script>x</script>');
});

test('headings and plain paragraphs with line breaks', () => {
  const b = parse('## План\nпервая строка\nвторая строка');
  assert.deepEqual(b.map((x) => x.type), ['h', 'p']);
  assert.equal(b[1].lines.length, 2);
});
