'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { conversationOnly } = require('../src/main/conversation');
const { reviewAnswer } = require('../src/main/answer-review');

test('social messages do not need web search or PC tools', () => {
  for (const text of ['Привет, как дела?', 'приветик', 'приветики', 'Я тебя люблю', 'Капри, давай поговорим', 'Мне грустно сегодня', 'Как ты думаешь, что такое дружба?', 'I love you']) {
    assert.equal(conversationOnly(text), true, text);
  }
});

test('requests for actions and ambiguous agreements keep normal tools', () => {
  for (const text of ['давай', 'да', 'Привет, открой браузер', 'Я тебя люблю, найди новости', 'найди информацию о погоде', 'Как ты думаешь, проверь файл', 'Капри, удали программу', 'Привет (Files: C:/photo.png)']) {
    assert.equal(conversationOnly(text), false, text);
  }
});

test('simple explanations and repetition skip tools while live facts and screen tasks keep them', () => {
  for (const text of ['Что такое радуга?', 'Объясни фотосинтез', 'Скажи блять', 'Повтори привет', 'Переведи привет на английский']) assert.equal(conversationOnly(text), true, text);
  for (const text of ['Объясни ошибку на экране', 'Расскажи про погоду сегодня', 'Скажи и открой браузер', 'давай', 'Объясни почему компьютер тормозит']) assert.equal(conversationOnly(text), false, text);
});

test('final review retains context beyond the last two exchanges and requires Cyrillic', async () => {
  let prompt;
  await reviewAnswer({ draft: 'Барсик.', messages: [
    { role: 'user', content: 'Кота зовут Барсик.' },
    { role: 'assistant', content: 'Запомнила.' },
    { role: 'user', content: 'Привет.' },
    { role: 'assistant', content: 'Привет.' },
    { role: 'user', content: 'Как зовут моего кота?\n\n(Note for you, never repeat it: internal note)' },
  ], ask: async (p) => { prompt = p; return 'Твоего кота зовут Барсик.'; } });
  assert.match(prompt, /Кота зовут Барсик/);
  assert.match(prompt, /Cyrillic/);
  assert.doesNotMatch(prompt, /internal note/);
});

test('review respects the swearing toggle independently of adult mode', async () => {
  for (const allowSwearing of [true, false]) {
    let prompt;
    const text = await reviewAnswer({ draft: 'Блять.', messages: [{ role: 'user', content: 'скажи блять' }], adultMode: false, allowSwearing,
      ask: async p => { prompt = p; return 'Блять.'; } });
    assert.match(prompt, allowSwearing ? /Swearing is enabled independently/ : /Swearing is disabled/);
    assert.equal(text, 'Блять.');
  }
});
