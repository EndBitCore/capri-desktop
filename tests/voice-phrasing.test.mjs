import test from 'node:test';
import assert from 'node:assert/strict';
import { pieces } from '../src/renderer/js/tts.js';
import { forVoice } from '../src/renderer/js/speech.js';

test('long spoken sentences keep every word in order including an earlier short sentence', () => {
  const text = 'Сначала короткая фраза. ' + Array.from({length: 160}, (_, i) => `слово${i}`).join(' ') + ', затем конец. Последняя фраза.';
  const chunks = pieces(text);
  assert.equal(chunks.join(' '), text);
  assert.ok(chunks.every(part => part.length <= 260));
});

test('speech chunks preserve decimals, mixed language names and question endings', () => {
  const text = 'Версия 3.14 работает с Fish Audio. Как тебе такой вариант?';
  assert.deepEqual(pieces(text), [text]);
  assert.deepEqual(pieces('  '), []);
  const token = 'а'.repeat(700);
  assert.equal(pieces(token).join(''), token);
});

test('speech reads a Markdown link label instead of removing its title', () => {
  const shown = 'Открыла [Marconi Union — Weightless](https://www.youtube.com/watch?v=UfcAVejslrU).';
  assert.equal(forVoice(shown).text, 'Открыла Marconi Union, Weightless.');
});
