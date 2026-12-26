import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Chat, clean, setSentenceCap } = await import('../src/renderer/js/chat.js');

test('legacy presentation tags stay out of visible replies', () => {
  assert.equal(clean('[[voice: Краткий вывод.]] Подробный ответ.'), 'Подробный ответ.');
});

test('streamed replies remain visible without a speech service', () => {
  setSentenceCap(0);
  const shown = [];
  const chat = Object.assign(Object.create(Chat.prototype), {
    turn: 7, answer: '', brain: { lang: 'ru' },
    panel: { stream: text => shown.push(text), setFace() {} },
    host: { chatLive() {} }, recordFeeling() {}, live() {},
  });
  chat.onDelta(7, 'Первый шаг. ');
  chat.onDelta(7, 'Второй шаг.');
  assert.equal(shown.at(-1), 'Первый шаг. Второй шаг.');
});
