// v46: her feeling for an answer, her interjections kept for a voice
import test from 'node:test';
import assert from 'node:assert/strict';
import { feelOf, faceOf, forVoice, isInterjection } from '../src/renderer/js/speech.js';

test('speech shortens filenames and installer details without changing surrounding prose', () => {
  assert.equal(forVoice('Installing VSCodeUserSetup-x64-1.95.3.exe now.').text, 'Installing VSCode now.');
  assert.equal(forVoice('Downloaded ChromeSetup.exe.').text, 'Downloaded Chrome.');
  assert.equal(forVoice('Open annual_report_2026.pdf, please.').text, 'Open annual report, please.');
  assert.equal(forVoice('Installing C:\\Users\\Test\\Downloads\\Capri-Setup-0.9.33.exe. Please wait.').text,
    'Installing Capri. Please wait.');
  assert.equal(forVoice('Open "C:\\My Files\\annual report.pdf" now.').text, 'Open "annual report" now.');
  assert.equal(forVoice('Version 1.2.3 is ready at https://example.com/download.').text,
    'Version 1.2.3 is ready at example.com');
});
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { clean, mood } = await import('../src/renderer/js/chat.js');

test('prepared speech resumes when enabled, drops busy remarks and remembers alternating repeats', async () => {
  const { Chat } = await import('../src/renderer/js/chat.js');
  const spoken = [];
  const chat = Object.assign(Object.create(Chat.prototype), {
    vc: { voiceOn: false, speaking: false, hushed: () => false },
    speak: text => spoken.push(text),
  });
  const originalNow = Date.now;
  let now = 100000;
  Date.now = () => now;
  try {
    chat.scripted('Привет!');
    chat.vc.voiceOn = true;
    chat.scripted('Привет!');
    now += 1000;
    chat.scripted('Другая фраза.');
    now += 30000;
    chat.vc.speaking = true;
    chat.scripted('Другая фраза.');
    chat.vc.speaking = false;
    chat.scripted('Другая фраза.');
    now += 31000;
    chat.scripted('ПРИВЕТ!');
    assert.deepEqual(spoken, ['Привет!', 'Другая фраза.']);
    now += 30 * 60000;
    chat.scripted('Привет!');
    assert.equal(spoken.length, 3);
  } finally { Date.now = originalNow; }
});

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
