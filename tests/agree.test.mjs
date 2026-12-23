// "давай", "да", "ok" right after her offer: she's told to do it now
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { AGREE } = await import('../src/renderer/js/chat.js');

test('agreeing words are read as "do it"', () => {
  for (const s of ['давай', 'Давай!', 'да', 'ок', 'ну давай', 'давай, делай', 'конечно', 'go ahead', 'yes please', 'сделай это']) assert.ok(AGREE.test(s), s);
  for (const s of ['давай поговорим о погоде и котиках сегодня вечером', 'дальше', 'а ты кто?', 'okно']) assert.ok(!AGREE.test(s), s);
});

test('her role and character have defaults to show and rewrite', async () => {
  const { DEFAULT_ROLE, DEFAULT_CHARACTER } = await import('../src/renderer/js/role.js');
  assert.match(DEFAULT_ROLE, /Capri/);
  assert.ok(DEFAULT_CHARACTER.length > 100 && DEFAULT_CHARACTER.length <= 4000);
});
