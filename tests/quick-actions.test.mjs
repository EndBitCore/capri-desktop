import test from 'node:test';
import assert from 'node:assert/strict';
import {parseQuick, powerIntent, timedPower, examples, timerSummary, performQuick} from '../src/main/quick-actions.js';
import graphs from '../src/main/command-graphs.js';
const {findCommand,libraryWithLocal}=graphs;

import {TaskLedger} from '../src/main/task-harness.js';
import {taskIntent,standalonePcRequest} from '../src/main/task-intent.js';

globalThis.matchMedia = () => ({matches:false,addEventListener(){},addListener(){}});
globalThis.window = globalThis;
const {Chat} = await import('../src/renderer/js/chat.js');
const {LINES} = await import('../src/renderer/js/lines.js');

test('batch confirms once and stops before power on failed close', async()=>{
  const intent = parseQuick('закрой браузер, поставь музыку на паузу и выключи ПК через час');
  for (const mode of ['deny','failed','ok']) {
    const calls = [], cfg = {};
    const result = await performQuick(intent,{
      goal:'batch',load:()=>cfg,ledger:new TaskLedger(null),signal:new AbortController().signal,
      resolveApp:async()=>({name:'chrome'}),
      ask:async()=>{calls.push('ask');return mode!=='deny';},
      closeApp:async()=>{calls.push('close');return {closed:mode==='ok'};},
      media:async action=>{calls.push(action);return true;},
      power:async(what,seconds)=>{
        calls.push(seconds);
        const made=Date.now();
        cfg.powerTimer={what,made,at:made+seconds*1000};
        return true;
      }
    });
    assert.deepEqual(calls,mode==='deny'?['ask']:mode==='failed'?['ask','close']:['ask','close','pause',3600]);
    assert.equal(result.ok,mode==='ok');
  }
});

function fixture() {
  const chat = Object.create(Chat.prototype);
  const live = [], actions = [], status = [], commands = [];
  Object.assign(chat, {
    brain:{custom:{},lang:'ru',t:LINES.ru}, capri:{wake(){},pulse(){}},
    host:{
      chatStatus:async cached=>{status.push(cached);return {ok:false,code:'nomodel'};},
      chatMemory:async()=>[],chatRemember:async history=>({history}),chatLive:r=>live.push(r),
      quickAction:async (_,text)=>{commands.push(text);return parseQuick(text)?{ok:true,text:'Локально'}:null;},
      pcDo:async action=>{actions.push(action);return true;},chatSend:()=>assert.fail('unexpected inference')
    },
    panel:{say:()=>true,chatTurn(){},setFace(){},setSources(){},stream(){},setChatBusy(){},
      setActions:(buttons,fn)=>{chat.buttons=buttons;chat.choose=fn;}},
    watchSilence(){},history:[],apps:[],askedToClose:()=>null, countdown(){},addLine(){},
  });
  return {chat,live,actions,status,commands};
}

test('every settings example resolves through a local path without a selected model',()=>{
  const {chat} = fixture();
  for (const [,text] of examples) assert.ok(parseQuick(text) || chat.plainSteps(text), text);
  assert.equal(chat.plainSteps('Перезагрузи ПК через 10 минут')[0].seconds,600);
});
test('offline mainframe chat, aliases, and custom scenarios work before inference',async()=>{
  const {chat,live,status,commands} = fixture();
  await chat.sendFromOutside('покажи активные таймеры');
  assert.equal(live.at(-1).text,'Локально');
  chat.localCommands={aliases:[{on:true,phrase:'ритм',command:'покажи нагрузку ПК'}]};
  await chat.send('ритм');
  assert.equal(commands.at(-1),'покажи нагрузку ПК');
  chat.host.matchCommandGraph=async text=>text==='ритм'?'Сценарий':null;
  await chat.send('ритм');
  assert.equal(live.at(-1).text,'Сценарий');
  assert.deepEqual(status,[true]);
  await chat.send('как твои дела?');
  assert.match(live.at(-1).text,/Модель недоступна/);
});
test('shutdown only calls the stub after a single confirmation',async()=>{
  const {chat,actions,status} = fixture();
  await chat.sendFromOutside('выключи ПК через 30 минут');
  assert.deepEqual(actions,[]);
  assert.equal(chat.buttons.length,2);
  await chat.choose('yes');
  assert.deepEqual(actions,[{action:'power',what:'shutdown',seconds:1800}]);
  assert.deepEqual(status,[true]);
});
test('scope is explicit, negatives and compound requests do not execute a partial action',()=>{
  assert.equal(parseQuick('отсортируй иконки на рабочем столе по программам и играм').kind,'sort');
  assert.equal(parseQuick('отсортируй иконки на столе по играм и программам').kind,'sort');
  for (const s of ['не включай танцы','как выключить танцы','включи танцы и открой игру','открой документы и удали файл','покажи файлы в загрузках\n(Files: a)'])
    assert.equal(parseQuick(s),null,s);
  assert.deepEqual(parseQuick('перенеси «мой отчёт.pdf» из загрузок в документы'),
    {group:'folders',kind:'move',folder:'downloads',name:'мой отчёт.pdf',target:'documents'});
  assert.equal(parseQuick('найди файл отчёт.pdf'),null);
  assert.equal(parseQuick('найди текст «код» в файле вторая версия.txt в документах').name,'вторая версия.txt');
  assert.equal(parseQuick('переименуй "C:\\Temp\\a.txt" в b.txt').folder,'C:\\Temp');
});
test('timer answer uses the same queue and ignores expired items',()=>{
  const now=Date.now();
  const text=timerSummary({reminders:[{id:'expired',at:now-1,text:'просрочен'},{id:'a',at:now+2000,text:'чай'}],
    powerTimer:{id:'b',what:'restart',at:now+60000,made:now}},now);
  assert.match(text,/чай.*2 с\nПерезагрузка.*1 мин/);
  assert.doesNotMatch(text,/просрочен/);
});
test('one file plan approval, no retry after denial, permission change or missing verification',async()=>{
  for(const mode of ['deny','disable','unverified','allow']){
    const cfg={},ledger=new TaskLedger(null);
    let asks=0,runs=0;
    const result=await performQuick(parseQuick('перенеси a.txt из загрузок в документы'),{
      goal:'перенос',signal:new AbortController().signal,ledger,load:()=>cfg,
      ask:async request=>{asks++;assert.equal(request.kind,'file_plan');if(mode==='disable')cfg.pcControl=false;return mode!=='deny';},
      planner:{prepare:async()=>({ok:true,text:'План',planId:'test'}),cancel(){},
        execute:async()=>{runs++;return {ok:true,verified:mode==='allow',text:'Итог',changed:1};}}
    });
    assert.equal(asks,1);
    assert.equal(runs,['deny','disable'].includes(mode)?0:1);
    assert.equal(result.ok,mode==='allow');
    const task=ledger.snapshot().tasks[0];
    assert.equal(task.calls,0);
    assert.equal(task.status==='completed',mode==='allow');
  }
});
test('standalone PC context stays separate from personal requests and followups',()=>{
  assert.equal(standalonePcRequest(taskIntent('Проверь загрузку процессора')),true);
  for(const text of ['Покажи мои файлы','Открой эту папку','Проверь его диск','Привет','Покажи предыдущий файл'])
    assert.equal(standalonePcRequest(taskIntent(text)),false,text);
});

test('real power route waits for approval and for both the OS and queue (stubbed)',async()=>{
  for (const mode of ['allow','deny','failed','no-timer']) {
    const {chat,live,status}=fixture();
    const cfg={},ledger=new TaskLedger(null);
    let asks=0,calls=0;
    chat.host.planPower=async (id,goal,what,seconds)=>performQuick(powerIntent(what,seconds),{
      goal, signal:new AbortController().signal, ledger,load:()=>cfg,
      ask:async request=>{asks++;assert.match(request.text,/10 мин/);return mode!=='deny';},
      power:async (kind,delay)=>{
        assert.equal(asks,1); calls++;
        assert.equal(kind,'restart'); assert.equal(delay,600);
        const made=Date.now();
        if(mode==='allow')cfg.powerTimer={id:'test',what:kind,made,at:made+delay*1000};
        return mode!=='failed';
      }
    });
    await chat.sendFromOutside('Перезагрузи ПК через 10 минут');
    assert.deepEqual(status,[true]);
    assert.equal(calls,mode==='deny'?0:1);
    assert.equal(asks,1);
    assert.equal(ledger.snapshot().tasks[0].status==='completed',mode==='allow');
    assert.equal(live.at(-1).text.includes('Таймер в очереди'),mode==='allow');
  }
});

test('local settings, downloads and folder choices use live data and respect disabled controls',async()=>{
  const cfg={},ledger=new TaskLedger(null);
  const run=(goal,extra={})=>performQuick(parseQuick(goal),{
    goal,ledger,signal:new AbortController().signal,load:()=>cfg,save:patch=>Object.assign(cfg,patch),...extra
  });
  assert.equal(parseQuick('Включи танцы'),null);
  assert.equal(parseQuick('Выключи танцы'),null);
  assert.match((await run('Проверь состояние загрузок Капри',{downloads:()=>[{id:'test',pct:35,total:100}]})).text,/35%/);
  const choice=await run('Найди текст «код» в файле a.txt',{ask:async()=> 'Документы',planner:{prepare:async intent=>({ok:true,text:intent.folder})}});
  for (const level of [0,1,37,99,100]) {
    const result = await run('Поставь громкость на '+level+' процентов',{volume:async value=>({level:value})});
    assert.equal(result.text,'Громкость '+level+'%');
  }
  assert.equal(parseQuick('Громкость 101%'),null);
  assert.equal(choice.text,'documents');
  cfg.pcControl=false;
  assert.equal((await run('Покажи активные таймеры')).ok,false);
});

test('parameterized presets accept digits and speech and reject invalid delays',()=>{
  for(const [text,what,seconds] of [
    ['Выключи ПК через сорок пять минут','shutdown',2700],
    ['Перезагрузка через 73','restart',4380],
    ['Выключение через полчаса','shutdown',1800],
    ['Перезагрузи компьютер через два часа пятнадцать минут','restart',8100],
    ['Выключи комп через 31с','shutdown',31],
  ]){
    const {graph,input}=findCommand(null,text,true);
    assert.equal(graph.nodes[0].value,what);
    assert.equal(timedPower(what,input.query)?.seconds,seconds);
  }
  for(const raw of ['','0','-15','минут','ноль минут','3.5 часа','три минуты и удали файл','30 минут 40 минут'])
    assert.equal(timedPower('shutdown',raw),null,raw);
  assert.equal(parseQuick('громкость семьдесят пять процентов').level,75);
  for(let n=0;n<=100;n++)assert.equal(parseQuick('громкость '+n+'%').level,n);
});

test('saved presets upgrade once and preserve disabled status',()=>{
  const old=libraryWithLocal(null).filter(g=>g.id!=='local-text-search').map(g=>
    g.id==='local-shutdown'?{...g,enabled:false,phrases:['Выключи ПК через 30 минут','Мой таймер {query}']}:g);
  const library=libraryWithLocal([...old,...['local-find','local-evening','local-pause'].map(id=>({id,enabled:true}))]);
  assert.equal(libraryWithLocal(library),library);
  assert.equal(new Set(library.map(g=>g.id)).size,library.length);
  assert.ok(!library.some(g=>['local-evening','local-find','local-pause'].includes(g.id)));
  assert.ok(library.some(g=>g.id==='local-text-search'));
  assert.equal(findCommand(library,'Выключи ПК через 60 минут'),null);
  assert.ok(library.find(g=>g.id==='local-shutdown').phrases.includes('Мой таймер {query}'));
});
