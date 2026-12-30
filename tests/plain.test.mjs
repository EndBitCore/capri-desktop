// Plain commands are done at once, even with her hands: her brain is never asked for "открой цмд" or the settings
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Chat, imagesAsked, webAsked } = await import('../src/renderer/js/chat.js');
const { LINES } = await import('../src/renderer/js/lines.js');
const { backgroundRecording } = await import('../src/main/song-request.js');

function quietFixture(extraHost={}) {
 const events={speech:[],live:[],stream:[],thinking:[],actions:[],model:0,memoryPasses:0,stopped:[]};
 const instance=Object.create(Chat.prototype);
 Object.assign(instance,{open:true,turn:0,history:[],hands:true,agent:false,apps:[],look:null,reminders:null,answer:'',
  brain:{custom:{},lang:'ru',t:LINES.ru},capri:{pulse(){}},
  vc:{asked(){},said:text=>events.speech.push(text),stopTalking(){}},
  panel:{setChatBusy(){},setSources(){},setActions(){},chatTurn(){},stream:text=>events.stream.push(text),setFace(){}},
  host:{chatRemember:async history=>({history}),chatLive:result=>events.live.push(result),thinking:state=>events.thinking.push(state),
   chatSend:()=>{events.model++;throw Error('Short command reached a model');},chatStop:id=>events.stopped.push(id),
   media:async action=>{events.actions.push(action);return true;},pcDo:async action=>{events.actions.push(action);return {level:30};},
   resumeMusic:async()=>{events.actions.push('resumeMusic');return {ok:true};},
   youtube:async query=>{events.actions.push({youtube:query});return {title:query};},
   music:async query=>{events.actions.push({spotify:query});return true;},
   findLaunch:async()=>({kind:'app',name:'Notepad'}),launch:async()=>({ok:true}),...extraHost},
  zap(){},scheduleLongMemory(){events.memoryPasses++;},askedToClose:()=>null,
 });
 return {instance,events};
}

test('power requests use Windows directly, with visible cancellation and no false success', async () => {
  for (const result of [true,false,{ok:false}]) {
    const {instance,events}=quietFixture({pcDo:async req=>{events.actions.push(req);return result;}});
    instance.reminders={upcoming:[]};
    instance.panel.setTicker=()=>{};
    let accept;
    instance.panel.setActions=(actions,callback)=>{if(actions.length)accept=callback;};
    instance.addLine=(_,line)=>events.stream.push(line);
    await instance.send('выключи комп через 30 минут');
    assert.equal(events.actions.length,0);
    await accept('yes');
    clearInterval(instance.counting);
    assert.deepEqual(events.actions[0],{action:'power',what:'shutdown',seconds:1800});
    assert.equal(Boolean(instance.shutdown),result===true);
    instance.shutdown={at:Date.now()+1800000,what:'shutdown'};
    await instance.send('отмени выключение пк');
    assert.equal(events.model,0);
    assert.equal(events.actions[1].what,'cancel');
    assert.equal(Boolean(instance.shutdown),result!==true);
    assert.match(events.stream.at(-1),result===true?/отменено|отменена/i:/не подтвердила/);
  }
});

test('explicit memory saves full text without PC control or a model and links the user message', async () => {
  const saved = [];
  const { instance, events } = quietFixture({
    chatRememberFact: async (text, id) => { saved.push({ text, id }); return { ok: true }; },
  });
  instance.brain.custom.pcControl = false;
  const text = `Новый проект — Маяк.\n${'Детали задания '.repeat(24).trim()}`;
  await instance.send(`Капри, запомни, что ${text}`);
  assert.deepEqual(saved, [{ text, id: `${instance.history[0].t}:user` }]);
  assert.equal(events.model, 0);
  assert.match(events.live.at(-1).text, /запомню/i);
});

test('remember this links to the previous user message, not Capri’s answer', async () => {
  const { memoryCapture } = await import('../src/renderer/js/memory-capture.mjs');
  const history = [{ role: 'user', content: 'Кота зовут Луна', id: 'my-message' },
    { role: 'assistant', content: 'Достойное имя.' }, { role: 'user', content: 'Сохрани это в память.' }];
  assert.deepEqual(memoryCapture('Сохрани это в память.', history), { text: 'Кота зовут Луна', sourceMessageId: 'my-message' });
  assert.equal(memoryCapture('Запомни.').text, '');
});

test('opening YouTube routes directly to the website before installed apps or a model', async () => {
  for (const command of ['открой ютуб', 'открой ютуб в браузере', 'Капри, открой в браузере YouTube']) {
    const opened = [];
    const { instance, events } = quietFixture({
      openSite: async url => { opened.push(url); return true; },
      findLaunch: async () => assert.fail('YouTube must not resolve against installed applications'),
    });
    await instance.send(command);
    assert.deepEqual(opened, ['https://www.youtube.com/']);
    assert.equal(events.model, 0);
    assert.match(events.live.at(-1).text, /Открыла YouTube в браузере/);
  }
});

test('short commands execute without a model, thinking, speech or an assistant bubble',async()=>{
 for(const route of [{hands:true,agent:false},{hands:false,agent:false},{hands:false,agent:true},{hands:true,agent:false,voice:true}]){
 for(const command of ['пауза','громкость 30','останови музыку','продолжи','продолжи.','включи музыку','Капри, включи музыку, пожалуйста','включи Queen Bohemian Rhapsody','включи Queen в Spotify','включи Queen в YouTube']){
  const {instance,events}=quietFixture({findLaunch:async()=>null});Object.assign(instance,route);await instance.send(command,{voice:route.voice});
  assert.equal(instance.turn,0);assert.equal(events.model,0,JSON.stringify({command,route}));assert.deepEqual(events.thinking,[]);assert.deepEqual(events.speech,[]);
  assert.deepEqual(events.stream,['']);assert.equal(events.live.at(-1).text,'');assert.equal(events.live.at(-1).done,true);
  assert.equal(instance.history.length,1);assert.equal(instance.history[0].content,command);assert.equal(instance.history[0].commandResult.ok,true);
  assert.equal(events.memoryPasses,0);
 }
 }
});

test('Mainframe commands use the same silent music path',async()=>{
 const {instance,events}=quietFixture();
 await instance.sendFromOutside('включи музыку');
 assert.deepEqual(events.actions,['resumeMusic']);
 assert.equal(events.model,0);assert.deepEqual(events.speech,[]);
 assert.equal(instance.history[0].commandResult.ok,true);
});

test('Fortnite launches directly with or without a conversational preamble', async () => {
  for (const command of ['открой fortnite', 'Давай поиграем. Открой Fortnite.']) {
    for (const route of [{ handlesTools: true, agent: false }, { handlesTools: false, agent: true }]) {
      const calls = [];
      const game = { kind: 'epic', name: 'Fortnite', id: 'fn:test:Fortnite' };
      const { instance, events } = quietFixture({
        findLaunch: async text => { calls.push(text); return game; },
        launch: async item => { calls.push(item); return { ok: true }; },
      });
      Object.assign(instance, { hands: route.handlesTools, agent: route.agent });
      await instance.send(command);
      assert.match(calls[0], /^открой fortnite\.?$/iu);
      assert.deepEqual(calls.slice(1), [game]);
      assert.equal(events.model, 0);
      assert.match(events.live.at(-1).text, /Передала команду запуска Fortnite в Epic Games/);
      assert.match(events.speech.at(-1), /Запуск ещё не подтверждён/);
    }
  }
  const missing = quietFixture({ findLaunch: async () => null });
  await missing.instance.send('Давай поиграем. Открой Fortnite.');
  assert.match(missing.events.live.at(-1).text, /Не нахожу «Fortnite»/);
  assert.equal(missing.events.model, 0);
  assert.equal(missing.instance.plainCommand('как открыть Fortnite?'), null);
});

test('a running game and a failed launcher produce visible and spoken feedback', async () => {
  for (const [result, expected] of [
    [{ ok: true, status: 'alreadyRunning' }, /Fortnite уже запущена/],
    [{ ok: false, error: 'Epic launcher unavailable' }, /Epic launcher unavailable/],
  ]) {
    const { instance, events } = quietFixture({
      findLaunch: async () => ({ kind: 'epic', name: 'Fortnite', id: 'fn:test:Fortnite' }),
      launch: async () => result,
    });
    await instance.send('открой Fortnite');
    assert.match(events.live.at(-1).text, expected);
    assert.match(events.speech.at(-1), expected);
    assert.equal(events.model, 0);
  }
});

test('all application launch routes show and speak the observed result', async () => {
 for(const kind of ['system','app','path','file','steam','epic']) {
  for(const [result,expected] of [
   [{ok:true,status:'running'},/процесс проверен|вижу процесс|процесс на месте/i],
   [{ok:true,status:'alreadyRunning'},/уже запущена/],
   [{ok:true,status:'launchRequested'},/Запуск ещё не подтверждён/],
   [{ok:false,error:'Launch failed'},/Launch failed/],
  ]) {
   const {instance,events}=quietFixture({findLaunch:async()=>({kind,id:'C:\\Apps\\Sample.exe',name:'Sample'}),launch:async()=>result});
   await instance.send('открой Sample');
   assert.match(events.live.at(-1).text,expected,kind);
   assert.match(events.speech.at(-1),expected,kind);
   assert.equal(events.model,0);
  }
 }
});

test('the practical voice-command shortlist is parsed without a model',()=>{
 const {instance}=quietFixture();
 const commands=[
  ['Включи музыку','resumeMusic'],
  ['Включи песню Bohemian Rhapsody от Queen','play'],
  ['Пауза','media'],['Следующий трек','media'],
  ['Громкость 30','pc'],['Выключи звук','pc'],
  ['Открой Steam','open'],['Открой Discord','open'],['Открой папку Загрузки','open'],
  ['Поставь таймер на 10 минут','pc'],['Сделай скриншот','shot'],['Снимок области экрана','pc'],
  ['Закрой вкладку','appkey'],['Прокрути вниз','scroll'],['Прочитай выделенный текст вслух','read'],
 ];
 assert.equal(commands.length,15);
 for(const [command,kind] of commands)assert.equal(instance.plainCommand(command)?.kind,kind,command);
});

test('a failed short command reports the failure without a model retry, while reading aloud keeps its output',async()=>{
 const failed=quietFixture({media:async()=>false});await failed.instance.send('пауза');
 assert.equal(failed.events.model,0);assert.match(failed.events.live.at(-1).text,/Не удалось/);assert.equal(failed.instance.history[0].commandResult,undefined);
 assert.deepEqual(failed.events.speech,[],'command errors are visible without being spoken');
 assert.equal(failed.events.memoryPasses,0,'command failures do not schedule a background model pass');
 const read=quietFixture();await read.instance.send('прочитай вслух: «привет мир»');
 assert.equal(read.events.model,0);assert.equal(read.events.speech.at(-1),'привет мир');assert.equal(read.events.live.at(-1).text,'привет мир');
});

test('named music keeps the exact title and artist and never falls through to a model',async()=>{
 const {instance,events}=quietFixture({findLaunch:async()=>{throw Error('An explicit song must not be resolved as a program');}});
 await instance.send('включи песню Bohemian Rhapsody от Queen');
 assert.deepEqual(events.actions,[{youtube:'Bohemian Rhapsody от Queen'}]);
 assert.equal(events.model,0);assert.deepEqual(events.speech,[]);
 assert.equal(instance.history[0].commandResult.ok,true);
 assert.match(instance.history[0].commandResult.summary,/Звук не проверен/);
 for(const song of ['Ночь и тишина','Earth Wind and Fire','Hello, Goodbye']){
  const next=quietFixture({findLaunch:async()=>null});
  await next.instance.send(`включи песню ${song}`);
  assert.deepEqual(next.events.actions,[{youtube:song}]);
  assert.equal(next.events.model,0);assert.deepEqual(next.events.speech,[]);
 }
 const spotify=quietFixture();
 await spotify.instance.send('включи Next Episode в Spotify');
 assert.deepEqual(spotify.events.actions,[{spotify:'Next Episode'}]);
});

test('music lookup failures stay text-only and are not recorded as playback success',async()=>{
 const {instance,events}=quietFixture({youtube:async()=>({matched:false,reason:'unavailable'})});
 await instance.send('включи Queen в YouTube');
 assert.equal(events.model,0);assert.deepEqual(events.speech,[]);
 assert.equal(instance.history[0].commandResult,undefined);
 assert.ok(events.live.at(-1).text.length>0);
 const failed=quietFixture({resumeMusic:async()=>({ok:false,error:'player failed'})});
 await failed.instance.send('включи музыку');
 assert.equal(failed.events.model,0);assert.deepEqual(failed.events.speech,[]);
 assert.match(failed.events.live.at(-1).text,/Проверь плеер/);
});

test('a favorite goes to the dialogue and a namesake triggers a spoken clarification', async () => {
  const favorite = quietFixture();
  for (const prompt of ['включи свою любимую песню', 'включи свою любимую песню в YouTube', 'play your favorite song']) {
    assert.equal(favorite.instance.plainCommand(prompt), null);
  }
  const ambiguous = quietFixture({youtube:async()=>({matched:false,reason:'no_match'})});
  await ambiguous.instance.send('включи песню Ночь', { voice: true });
  assert.match(ambiguous.events.speech.at(-1), /исполнителя/);
  assert.equal(ambiguous.events.model, 0);
  assert.equal(ambiguous.instance.history[0].commandResult, undefined);
});

test('typed and misrecognized background requests go straight to music from the chat', async () => {
  for (const [command, voice] of [
    ['включи спокойную музыку на фон.', false],
    ['включи какую нибуть спокойную музыку', true],
    ['включи какую нибудь спокойную музыку', false],
    ['включи какой-нибудь спокойный мелодинофон.', true],
  ]) {
    const { instance, events } = quietFixture({
      findLaunch: () => assert.fail('A background music request is not an app name'),
      youtube: async query => {
        const recording = backgroundRecording(query);
        assert.ok(recording, query);
        events.actions.push(recording.id);
        return { matched: true, title: recording.title, artist: recording.artist };
      },
    });
    await instance.send(command, { voice });
    assert.deepEqual(events.actions, ['UfcAVejslrU']);
    assert.equal(instance.history[0].commandResult.ok, true);
    assert.equal(events.model, 0);
    assert.deepEqual(events.speech, []);
  }
});

test('no music session asks one concrete question without generating a model answer',async()=>{
 const {instance,events}=quietFixture({resumeMusic:async()=>({ok:false,needsMusic:true})});
 await instance.send('включи музыку');
 assert.equal(events.model,0);assert.deepEqual(events.thinking,[]);
 assert.match(events.live.at(-1).text,/Какой трек/);
 assert.equal(events.speech.length,1);
 assert.equal(instance.history[0].commandResult,undefined);
});

test('a short sequence of completed controls stays silent',async()=>{
 const {instance,events}=quietFixture();
 await instance.send('поставь громкость 30 и пауза');
 assert.equal(events.model,0);assert.deepEqual(events.speech,[]);
 assert.equal(instance.history[0].commandResult.ok,true);
 assert.deepEqual(events.stream,['']);
});

test('stop stays stop and never becomes installation',async()=>{
 const {instance,events}=quietFixture();instance.turn=7;
 await instance.send('останови');
 assert.deepEqual(events.stopped,[7]);assert.equal(events.model,0);assert.deepEqual(events.actions,[]);assert.equal(events.live.at(-1).text,'');assert.deepEqual(events.speech,[]);
 const original=quietFixture();await original.instance.send('Капри, останови музыку');
 assert.equal(original.instance.history[0].content,'Капри, останови музыку');assert.deepEqual(original.events.actions,['pause']);
});

test('a silent result remains available to future dialogue without adding a visible assistant reply',async()=>{
 const {instance}=quietFixture();await instance.send('пауза');instance.persona=()=> 'Fixture';
 const messages=instance.buildMessages([...instance.history,{role:'user',content:'что ты сделала?'}]);
 assert.equal(instance.history.length,1);assert.equal(messages[1].content,'пауза');
 assert.equal(messages[2].role,'assistant');assert.match(messages[2].content,/completed silently/);
 assert.equal(messages.at(-1).content,'что ты сделала?');
});

// asked() and plainCommand() only read the message: a Chat without its window is enough for them
const chat = Object.create(Chat.prototype);
Object.assign(chat, { reminders: null, look: null, apps: [], history: [], brain: { custom: {}, lang: 'ru' } });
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

test('news and explicit browser searches route to web with the requested target intact', () => {
  assert.equal(webAsked('открой новости'), 'новости');
  assert.equal(webAsked('Открой мне погоду'), 'погоду');
  assert.equal(webAsked('найди в браузере и открой funpay'), 'funpay');
  assert.equal(webAsked('найди funpay в браузере и открой funpay'), 'funpay');
  assert.equal(webAsked('открой и найди funpay'), 'funpay');
  assert.equal(webAsked('открой блокнот'), null);
});

test('opening news searches the browser and find-and-open acknowledges the returned site', async () => {
  for (const [command, query, expected] of [['открой новости', 'новости', undefined], ['найди в браузере и открой funpay', 'funpay', { openMatch: true }]]) {
    const calls = [];
    const { instance, events } = quietFixture({
      webSearch: async (target, options) => { calls.push([target, options]); return options?.openMatch ? { url: 'https://funpay.com/' } : true; },
      findLaunch: async () => assert.fail('routed to a local app search'),
    });
    await instance.send(command);
    assert.deepEqual(calls, [[query, expected]]);
    assert.equal(events.model, 0);
    assert.match(events.live.at(-1).text, expected ? /https:\/\/funpay\.com/ : /Открыла поиск/);
  }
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
