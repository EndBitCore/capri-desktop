'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { conversationOnly, hasReplyText } = require('../src/main/conversation');
const { reviewAnswer } = require('../src/main/answer-review');

test('fresh banter routes as chat and DeepSeek markup stays out of the public reply', () => {
  const { publicReply, socialReset } = require('../src/main/conversation');
  assert.equal(socialReset('Капри, пук!'), true);
  assert.equal(conversationOnly('пук'), true);
  assert.equal(socialReset('Продолжи поиск FunPay'), false);
  assert.equal(publicReply('< | | DSML | | calls>hidden</ | | DSML | | calls> Привет!'), 'Привет!');
  assert.equal(publicReply('Привет! <｜DSML｜function_calls>unfinished'), 'Привет!');
  assert.equal(publicReply('О, интересно. <capri-memory>[{"text":"private"}]</capri-memory>'), 'О, интересно.');
});

test('calendar recall uses local dates, skips actions and detects internal reports', () => {
  const { recallDay, isInternalReport } = require('../src/main/conversation');
  const now = new Date(2026, 11, 22, 18);
  const day = recallDay('помнишь о чем мы говорили 13 числа?', now);
  assert.deepEqual(day.start, new Date(2026, 11, 13));
  assert.deepEqual(day.end, new Date(2026, 11, 14));
  assert.deepEqual(recallDay('О чём говорили 30 числа?', now).start, new Date(2026, 10, 30));
  assert.deepEqual(recallDay('О чём говорили позавчера?', now).start, new Date(2026, 11, 20));
  assert.equal(recallDay('Удали переписку 13 числа', now), null);
  assert.equal(isInternalReport('Проверила лог через recall_conversation.'), true);
  assert.equal(isInternalReport('Ответила пользователю честно.'), true);
  assert.equal(isInternalReport('Мы говорили о картинках из Pinterest.'), false);
});

test('identity questions stay conversational and empty model metadata is not an answer', () => {
  for (const question of ['Кто твой создатель?', 'Кто тебя создал?', 'Ты ИИ?']) assert.equal(conversationOnly(question), true);
  for (const reply of ['', '...', '…', '[[feel: tease]] …', '<think>internal reasoning</think>']) assert.equal(hasReplyText(reply), false);
  assert.equal(hasReplyText('[[feel: tease]] Кёко, конечно.'), true);
});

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
