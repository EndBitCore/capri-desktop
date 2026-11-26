// Plain commands are done at once, even with her hands: her brain is never asked for "открой цмд" or the settings
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Chat, imagesAsked } = await import('../src/renderer/js/chat.js');

// asked() and plainCommand() only read the message: a Chat without its window is enough for them
const chat = Object.create(Chat.prototype);
Object.assign(chat, { reminders: null, look: null, apps: [], brain: { custom: {}, lang: 'ru' } });
chat.askedToClose = () => null;
const kind = (s) => {
  const a = chat.plainCommand(s);
  return a && (a.kind === 'pc' ? `pc:${a.what}${a.page ? `:${a.page}` : ''}` : a.kind);
};

test('one plain thing to do is done without her brain', () => {
  assert.equal(kind('открой цмд'), 'open');
  assert.equal(kind('Капри, открой настройки'), 'open');
  assert.equal(kind('открой настройки уведомлений'), 'pc:settings:notifications');
  assert.equal(kind('открой настройки автозагрузки'), 'pc:settings:startup');
  assert.equal(kind('громкость 30'), 'pc:volume');
  assert.equal(kind('пауза'), 'media');
  assert.equal(kind('запусти powershell'), 'open');
});

test('talk, questions and several steps go to her brain', () => {
  assert.equal(kind('привет, как дела?'), null);
  assert.equal(kind('открой цмд и удали временные файлы'), null);
  assert.equal(kind('почему у меня тормозит компьютер, проверь пожалуйста всё что можно и почини'), null);
  assert.equal(kind('удали файл test.txt с рабочего стола'), null);
});

const steps = (s, full = true) => {
  chat.brain.custom.fullAccess = full;
  return chat.plainSteps(s)?.map((a) => (a.name ? `${a.kind}:${a.name}` : a.kind === 'pc' ? `pc:${a.what}` : a.kind)) ?? null;
};

test('programs in and out, asked plainly', () => {
  assert.deepEqual(steps('скачать edge'), ['install:edge']);
  assert.deepEqual(steps('установи дискорд'), ['install:дискорд']);
  assert.deepEqual(steps('Капри, удали edge'), ['uninstall:edge']);
  assert.deepEqual(steps('удали программу стим'), ['uninstall:программу стим']);
  assert.equal(steps('удали файл отчет.docx'), null);
  assert.equal(steps('удали мусор из корзины'), null);
  assert.equal(steps('скачай видео с ютуба'), null);
  assert.equal(steps('удали edge', false), null); // without full access her brain asks first
});

test('several plain things in a row, in order', () => {
  assert.deepEqual(steps('открой cmd и в нем удали edge'), ['uninstall:edge']);
  assert.deepEqual(steps('удали edge, потом установи хром'), ['uninstall:edge', 'install:хром']);
  assert.deepEqual(steps('открой настройки и поставь громкость 30'), ['open', 'pc:volume']);
  assert.equal(steps('открой cmd и проверь почему тормозит комп'), null); // a step that needs thinking: all to her brain
});

test('Russian in Latin letters and English are read too', async () => {
  const { fromTranslit } = await import('../src/renderer/js/chat.js');
  assert.equal(fromTranslit('otkroi nastroiki'), 'открой настройки');
  assert.equal(fromTranslit('udali edge'), 'удали edge');
  assert.equal(fromTranslit('hello there'), null);
  assert.equal(fromTranslit('открой cmd'), null);
  assert.deepEqual(steps('otkroi tsmd'), ['open']);
  assert.deepEqual(steps('udali edge i ustanovi chrome'), ['uninstall:edge', 'install:chrome']);
  assert.deepEqual(steps('skachai diskord'), ['install:дискорд']);
  assert.deepEqual(steps('uninstall edge'), ['uninstall:edge']);
  assert.deepEqual(steps('remove steam'), ['uninstall:steam']);
  assert.deepEqual(steps('install discord'), ['install:discord']);
  assert.deepEqual(steps('open settings'), ['open']);
  assert.equal(steps('remove the file report.docx'), null);
});

test('a site asked for by address or by name opens, whatever it is', async () => {
  const { siteAsked } = await import('../src/renderer/js/chat.js');
  assert.equal(siteAsked('открой сайт example.org').url, 'https://example.org');
  assert.equal(siteAsked('открой сайт кинопоиск').url, 'https://duckduckgo.com/?q=!ducky%20%D0%BA%D0%B8%D0%BD%D0%BE%D0%BF%D0%BE%D0%B8%D1%81%D0%BA');
  assert.equal(siteAsked('open site github.com/mochiiwuff').url, 'https://github.com/mochiiwuff');
  assert.equal(siteAsked('открой блокнот'), null);
  assert.equal(siteAsked('открой report.docx'), null);
});

test('"end task": a program killed at once, by its name in either language', () => {
  const name = (s) => { const a = chat.plainCommand(s); return a?.kind === 'kill' ? a.name : null; };
  assert.equal(name('убей хром'), 'хром');
  assert.equal(name('заверши процесс discord'), 'discord');
  assert.equal(name('закрой стим через диспетчер задач'), 'стим');
  assert.equal(name('Капри, сними задачу телеграм'), 'телеграм');
  assert.equal(name('kill chrome'), 'chrome');
  assert.equal(name('останови таймер'), null);
});

test('rule34 is never opened, however it is said', async () => {
  const { siteAsked } = await import('../src/renderer/js/chat.js');
  for (const s of ['открой сайт rule34', 'открой rule34.xxx', 'открой сайт рул 34', 'открой сайт рул тридцать четыре', 'open site r34']) assert.equal(siteAsked(s)?.blocked, true, s);
});

test('image and browser searches open the browser, whatever her brain', () => {
  const a = imagesAsked('найди в Google изображения Cyberpunk найди на них себя');
  assert.equal(a.images, true);
  assert.equal(a.herself, true);
  assert.match(a.query, /cyberpunk/);
  assert.doesNotMatch(a.query, /себя|найди/);
  const b = imagesAsked('найди в браузере капри Cyberpunk');
  assert.equal(b.images, false);
  assert.match(b.query, /cyberpunk/);
  assert.equal(imagesAsked('найди файл отчёт'), null);
  assert.equal(imagesAsked('открой браузер'), null);
});

test('v48: "открой next gen up" opens the program, never skips your track', () => {
  assert.equal(kind('открой next gen up'), 'open');
  assert.equal(kind('запусти skip the line'), 'open');
  assert.equal(kind('следующий трек'), 'media');
  assert.equal(kind('скипни'), 'media');
});

test('v48: tabs without a browser named are its keys, done at once', () => {
  assert.equal(kind('закрой вкладку'), 'appkey');
  assert.equal(kind('открой новую вкладку'), 'appkey');
});

test('"next" is not a skip unless it is about music or all you said', () => {
  assert.notEqual(kind('давай проверим следующее обновление'), 'media');
  assert.notEqual(kind('открой следующую страницу'), 'media');
  assert.equal(kind('следующая песня'), 'media');
  assert.equal(kind('скипни'), 'media');
  assert.equal(kind('дальше'), 'media');
});

test('scrolling and reading aloud are plain commands', () => {
  assert.equal(kind('прокрути вниз'), 'scroll');
  assert.equal(chat.plainCommand('прокрути вверх на 3').pages, 3);
  assert.equal(chat.plainCommand('в конец страницы'), null);
  assert.equal(chat.plainCommand('пролистай в начало').way, 'top');
  assert.equal(kind('повтори'), 'read');
  assert.equal(chat.plainCommand('повтори').again, true);
  assert.equal(chat.plainCommand('прочитай вслух: «привет мир»').text, 'привет мир');
  assert.equal(chat.plainCommand('прочитай что на экране').source, 'screen');
  assert.equal(chat.plainCommand('прочитай выделенное').source, 'selection');
  assert.equal(kind('прочитай файл отчёт.docx'), null);
});
