import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Chat, clean, inputLayout, inferredReplyFeeling, textFixAsked } = await import('../src/renderer/js/chat.js');

test('translation without paste reaches selected-text or screen translation', () => {
  assert.equal(textFixAsked('переведи текст'), null);
  assert.equal(textFixAsked('переведи текст на экране'), null);
  assert.deepEqual(textFixAsked('переведи выделенное и вставь'), { mode: 'translate' });
});

test('Mainframe text fix follows the selection even after an earlier file attachment', async () => {
  const chat = Object.create(Chat.prototype);
  let routed;
  Object.assign(chat, {
    open: true, turn: 0, history: [{ role: 'user', content: 'Посмотри файл\n\n(Files: C:\\notes.txt (text))' }],
    brain: { lang: 'ru', custom: {} }, hands: false,
    host: { chatRemember() {}, emotionalState: async () => null },
    panel: { setChatBusy() {}, setSources() {}, setActions() {}, chatTurn() {} },
    capri: { pulse() {} },
    sendTextFix: async (fix) => { routed = fix; },
  });
  await chat.sendFromOutside('Исправь ошибки.');
  assert.deepEqual(routed, { mode: 'fix' });
});

test('a model that omits its feeling tag can change mood without guessing from neutral text', () => {
  assert.equal(inferredReplyFeeling('Ха-ха, это неожиданно.'), 'laugh');
  assert.equal(inferredReplyFeeling('Ого, вот это находка!'), 'surprise');
  assert.equal(inferredReplyFeeling('Ура, получилось!'), 'joy');
  assert.equal(inferredReplyFeeling('Открыл документ.'), 'calm');
});

test('automatic layout correction never rewrites Cyrillic, mixed text or intentional transliteration', () => {
  for (const text of ['я тебя люблю', 'мы дома', 'синий', 'руддщ цщкдв', 'привет, ChatGPT', 'privet kak dela', 'otkroi nastroiki', 'hello world', 'I love you', 'https://example.com/a_b#hello', '`ghbdtn`']) {
    assert.equal(inputLayout(text), null, text);
  }
  assert.deepEqual(inputLayout('z nt,z k.,k.'), { text: 'я тебя люблю', to: 'ru' });
  assert.deepEqual(inputLayout('ghbdtn rfr ltkf'), { text: 'привет как дела', to: 'ru' });
});

test('fresh screen answers are displayed once and cancelled answers stay hidden', async () => {
  const chat = Object.create(Chat.prototype);
  const displayed = [];
  Object.assign(chat, {
    turn: 7, brain: { lang: 'ru', custom: {}, t: { look: {} } }, look: { asked: true, effect() {} },
    panel: { stream: text => displayed.push(text), setFace() {}, setChatBusy() {} },
    host: { lookSnap: async () => ({ ok: true, id: 'fresh' }), lookSay: async request => {
      assert.equal(request.id, 'fresh');
      assert.deepEqual(request.history, []);
      return { ok: true, text: 'На экране открыт документ.' };
    } },
    remember() {}, lookPersona: () => '', languageNote: () => '',
  });
  await chat.sendLook('Что на экране?', 7);
  assert.deepEqual(displayed, ['На экране открыт документ.']);
  chat.turn = 8;
  chat.host.lookSay = async () => { chat.turn = 9; return { ok: true, text: 'Старый ответ.' }; };
  await chat.sendLook('Что на экране?', 8);
  assert.equal(displayed.length, 1);
});

test('normal Russian words and pronouns survive display cleanup', () => {
  for (const text of ['Мы дома.', 'Это мы, а это наши друзья.', 'Да, это мы.', 'Мы с тобой можем обсудить это.', 'Я тебя люблю.']) {
    assert.equal(clean(text, 'ru'), text);
    assert.equal(clean(text, 'en'), text);
  }
  assert.equal(clean('z nt,z k.,k.', 'ru'), 'Я тебя люблю');
});

test('code and links keep their exact spelling and punctuation', () => {
  for (const text of ['`my_variable = "мы"`', '```js\nconst x = "мы...";\nconsole.log(x);\n```', 'https://example.com/some_file#my_anchor', 'Мы используем `snake_case`, всё правильно.']) {
    assert.equal(clean(text, 'ru'), text);
  }
});

test('conversation prompt permits complete explanations and Russian answers', () => {
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { brain: { lang: 'ru', watching: false, custom: {} }, history: [], apps: [], hands: true });
  const prompt = chat.persona();
  assert.match(prompt, /For normal conversation, answer directly/);
  assert.match(prompt, /кириллицей/);
  assert.doesNotMatch(prompt, /Plain text, no markdown, no lists/);
  assert.match(chat.styleNote(), /written answer.*500 words/);
  const messages = chat.buildMessages([
    { role: 'user', content: 'Кота зовут Барсик.' },
    { role: 'assistant', content: 'Запомнила.' },
    { role: 'user', content: 'Как его зовут?' },
  ]);
  assert.equal(messages[1].content, 'Кота зовут Барсик.');
  assert.equal(messages.at(-1).content, 'Как его зовут?');
  const withStatus = chat.buildMessages([
    { role: 'user', content: 'Почему нет звука?' },
    { role: 'assistant', content: 'Голос сбоит: network', scripted: true },
    { role: 'assistant', content: 'Капри в сети.', scripted: true },
    { role: 'user', content: 'А сейчас?' },
  ]);
  assert.deepEqual(withStatus.slice(1).map(m => m.content), ['Почему нет звука?', 'А сейчас?']);
});

test('direct wording and profanity settings reach the actual prompt without sanitizing replies', () => {
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { brain: { lang: 'ru', custom: { adultMode: false, allowSwearing: true, dialogStyle: 'capri' } }, history: [], apps: [], hands: true });
  assert.match(chat.persona(), /скажи блять.*Блять\./);
  assert.match(chat.persona(), /Swearing is enabled independently of 18\+ mode/);
  assert.match(chat.styleNote(), /only the requested wording, even one word/);
  assert.equal(clean('[[feel: tease]] Блять.', 'ru'), 'Блять.');
  chat.brain.custom.allowSwearing = false;
  assert.match(chat.persona(), /Swearing is disabled/);
  assert.doesNotMatch(chat.persona(), /скажи блять/);
});

 test('an interrupted reply does not merge independent user requests',()=>{
  const chat=Object.create(Chat.prototype);Object.assign(chat,{brain:{lang:'ru',custom:{}},history:[],apps:[],hands:true});
  const messages=chat.buildMessages([{role:'user',content:'найди рецепт торта'},{role:'user',content:'надо впн скачать'}]);
  assert.equal(messages.at(-1).content,'надо впн скачать');assert.equal(messages.filter(m=>m.role==='user').length,2);
 });
test('model tool-call markup stays out of the chat even when it contains a URL', () => {
  assert.equal(clean('Ответ. <tool_call>{"name":"open_website","arguments":{"url":"https://example.com"}}</tool_call>'), 'Ответ.');
  assert.equal(clean('https://www.youtube.com/watch?v=abcdefghijk\\"}</tool_call>'), 'https://www.youtube.com/watch?v=abcdefghijk');
});
