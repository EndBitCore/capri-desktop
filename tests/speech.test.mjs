// v46: her feeling for an answer, her interjections kept for a voice
import test from 'node:test';
import assert from 'node:assert/strict';
import { feelOf, faceOf, forVoice, isInterjection } from '../src/renderer/js/speech.js';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { clean, mood } = await import('../src/renderer/js/chat.js');

test('her [[feel]] tag: read, never shown, and it picks her face', () => {
  assert.equal(feelOf('[[feel: tease]] Ну-ну, опять ты?'), 'tease');
  assert.equal(feelOf('[[mood: Смеюсь]] ха'), 'laugh');
  assert.equal(feelOf('[[feel: whatever]] hi'), '');
  assert.equal(feelOf('no tag'), '');
  assert.equal(faceOf('surprise'), 'wide');
  assert.equal(mood('Ого, правда?', feelOf('[[feel: sad]]')), 'aside');
  assert.doesNotMatch(clean('[[feel: joy]] Привет!'), /feel|\[/);
});

test('interjections stay, a stutter still goes', () => {
  assert.match(clean('Ха-ха, ну ты даёшь!'), /^Ха-ха, ну ты даёшь!$/);
  assert.match(clean('Ну-ну, посмотрим.'), /^Ну-ну/);
  assert.match(clean('М-м, вкусно.'), /^М-м/);
  assert.equal(clean('Я-я думаю, что да.'), 'Я думаю, что да.');
  assert.equal(clean('м-может быть.'), 'Может быть.');
  assert.ok(isInterjection('ой'));
});

test('her face from the words when there is no tag', () => {
  assert.equal(mood('Ха-ха, смешно'), 'laugh');
  assert.equal(mood('Ого, вот это да'), 'wide');
  assert.equal(mood('Хм, не знаю'), 'aside');
});

test('her text for a voice: pauses as commas, no emoji, a link as its site', () => {
  const v = forVoice('Ох — смотри 😀 https://www.youtube.com/watch?v=1 тут', '[[feel: excited]]');
  assert.equal(v.text, 'Ох, смотри youtube.com тут');
  assert.equal(v.feel, 'excited');
  assert.ok(v.voice.rate > 1);
});

test('v49: her last sentence stays — an interjection is not a sentence, a question after the cut is kept', async () => {
  const { setSentenceCap } = await import('../src/renderer/js/chat.js');
  setSentenceCap(2);
  assert.equal(clean('Ой! Хм. Резюме я не нашла на рабочем столе. Поищу в документах. Глянуть ещё в загрузках?'), 'Ой! Хм. Резюме я не нашла на рабочем столе. Поищу в документах. Глянуть ещё в загрузках?');
  assert.equal(clean('Раз два три. Четыре пять шесть. Семь восемь девять.'), 'Раз два три. Четыре пять шесть.');
  setSentenceCap(0);
});
