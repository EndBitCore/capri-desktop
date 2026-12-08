// Programs' own controls by their shortcuts (appkeys.js): read off a plain message, done without her brain
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { findAppKey, cheatSheet } = await import('../src/renderer/js/appkeys.js');
const { Chat } = await import('../src/renderer/js/chat.js');

const k = (s) => { const a = findAppKey(s); return a && `${a.id}:${a.action}:${a.keys}`; };

test('calls: mic, sound, camera', () => {
  assert.equal(k('замьють микрофон в дс'), 'discord:mute:ctrl+shift+m');
  assert.equal(k('размьють меня в дискорде'), 'discord:mute:ctrl+shift+m');
  assert.equal(k('выключи микро в discord'), 'discord:mute:ctrl+shift+m');
  assert.equal(k('заглуши дискорд'), 'discord:deafen:ctrl+shift+d');
  assert.equal(k('выключи звук в дс'), 'discord:deafen:ctrl+shift+d');
  assert.equal(k('прими звонок в дискорде'), 'discord:answer:ctrl+enter');
  assert.equal(k('выключи камеру в зуме'), 'zoom:video:alt+v');
  assert.equal(k('замуть меня в зуме'), 'zoom:mute:alt+a');
  assert.equal(k('mute me in teams'), 'teams:mute:ctrl+shift+m');
});

test('music, video, browser, editor', () => {
  assert.equal(k('следующий трек в спотифае'), 'spotify:next:ctrl+right');
  assert.equal(k('лайкни это в спотифай'), 'spotify:like:alt+shift+b');
  assert.equal(k('включи субтитры на ютубе'), 'youtube:subs:c');
  assert.equal(k('закрой вкладку в хроме'), 'browser:closetab:ctrl+w');
  assert.equal(findAppKey('закрой вкладку в хроме').proc, 'chrome');
  assert.equal(k('верни закрытую вкладку в браузере'), 'browser:reopen:ctrl+shift+t');
  assert.equal(k('открой терминал в вс код'), 'vscode:terminal:ctrl+backquote');
});

test('not a program control', () => {
  assert.equal(k('открой дискорд'), null);
  assert.equal(k('какой у меня диск C'), null);
  assert.equal(k('привет'), null);
  assert.equal(k('найди файл на диске D'), null);
});

test('the chat takes it at once', () => {
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { reminders: null, look: null, apps: [], history: [], brain: { custom: {}, lang: 'ru' } });
  chat.askedToClose = () => null;
  assert.equal(chat.plainCommand('замьють микрофон в дс')?.kind, 'appkey');
  assert.match(cheatSheet(), /Discord .*mute ctrl\+shift\+m/);
});

const tries = (s) => findAppKey(s)?.tries?.map((t) => `${t.id}:${t.action}`).join(',') ?? null;

test('said without the program: tried in each that could have it', () => {
  assert.equal(tries('выключи микрофон'), 'discord:mute,zoom:mute,teams:mute,meet:mute');
  assert.equal(tries('замьють меня'), 'discord:mute,zoom:mute,teams:mute,meet:mute');
  assert.equal(tries('вруби мик'), 'discord:mute,zoom:mute,teams:mute,meet:mute');
  assert.equal(tries('выключи наушники'), 'discord:deafen');
  assert.equal(tries('выруби уши'), 'discord:deafen');
  assert.equal(tries('отключи камеру'), 'zoom:video,teams:video,meet:video');
  assert.equal(tries('прими звонок'), 'discord:answer,teams:answer');
  assert.equal(tries('включи субтитры'), 'youtube:subs');
  assert.equal(tries('лайкни этот трек'), 'spotify:like');
});

test('typos and loose words', () => {
  assert.equal(k('замьють микрафон в дескорде'), 'discord:mute:ctrl+shift+m');
  assert.equal(k('вырубай уши в дискорде'), 'discord:deafen:ctrl+shift+d');
  assert.equal(k('следующий трек в спатифай'), 'spotify:next:ctrl+right');
  assert.equal(k('выключи микрофон'), 'discord:mute:ctrl+shift+m');
});

test('questions and other things stay with her brain', () => {
  assert.equal(findAppKey('какой у меня микрофон'), null);
  assert.equal(findAppKey('почему не работает камера'), null);
  assert.equal(findAppKey('проверь микрофон'), null);
  assert.equal(findAppKey('выключи звук'), null); // the PC's own sound (media keys)
});

test('music and video, in loose words: media keys', () => {
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { reminders: null, look: null, apps: [], history: [], brain: { custom: {}, lang: 'ru' } });
  chat.askedToClose = () => null;
  const m = (s) => { const a = chat.asked(s); return a && (a.kind === 'media' ? `media:${a.action}` : a.kind); };
  assert.equal(m('переключи видео'), 'media:next');
  assert.equal(m('скипни'), 'media:next');
  assert.equal(m('давай другую песню'), 'media:next');
  assert.equal(m('смени трек'), 'media:next');
  assert.equal(m('верни прошлое видео'), 'media:previous');
  assert.equal(m('останови музыку'), 'media:pause');
  assert.equal(m('сними с паузы'), 'media:play');
  assert.equal(m('выключи микрофон'), 'appkey');
});

test('a small brain thinking out loud: never shown', async () => {
  const { clean } = await import('../src/renderer/js/chat.js');
  assert.equal(clean('User: прости Thought: The user is apologizing, so I need to respond casually. Plan: Respond with a casual acceptance.'), '');
  assert.equal(clean('Thought: they want a joke. Response: Ладно, прощаю.'), 'Ладно, прощаю.');
  assert.equal(clean('Ладно, прощаю. Но в следующий раз — без этого.'), 'Ладно, прощаю. Но в следующий раз — без этого.');
  assert.equal(clean('Вот план: сначала спим, потом кодим.'), 'Вот план: сначала спим, потом кодим.');
});

test('v48: "закрой вкладку" with no browser named: Ctrl+W in the window you were in', async () => {
  const { findAppKey } = await import('../src/renderer/js/appkeys.js');
  const a = findAppKey('закрой вкладку');
  assert.equal(a.keys, 'ctrl+w');
  assert.equal(a.proc, '');
  assert.equal(findAppKey('верни закрытую вкладку').keys, 'ctrl+shift+t');
  assert.equal(findAppKey('новую вкладку открой').keys, 'ctrl+t');
});
