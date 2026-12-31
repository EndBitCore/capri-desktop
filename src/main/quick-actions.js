'use strict';

const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const timers = require('./timer-queue');

const commands = [
  ['undo','folders','Отмена переноса','Отмени последний перенос','Верни файлы на место','Отмени перемещение'],
  ['shutdown','power','Выключение через…','Выключи ПК через {query}','Выключи комп через {query}','Выключи компьютер через {query}','Выключи через {query}','Выключение через {query}','Выключение ПК через {query}'],
  ['restart','power','Перезагрузка через…','Перезагрузи ПК через {query}','Перезагрузи компьютер через {query}','Перезагрузи комп через {query}','Перезагрузи через {query}','Перезагрузка через {query}','Перезагрузка ПК через {query}'],
  ['cancel','power','Отмена выключения','Отмени выключение ПК','Отмени выключение компьютера','Отмени выключение'],
  ['timers','timer','Активные таймеры','Покажи активные таймеры','Какие таймеры стоят','Список таймеров'],
  ['downloads','folders','Папка загрузок','Открой загрузки','Открой папку загрузок'],
  ['site','web','Сайт example.org','Открой сайт example.org','Открой example.org'],
  ['play','media','Возобновить музыку','Включи музыку','Продолжи музыку','Возобнови воспроизведение'],
  ['volume','volume','Громкость','Громкость {query}','Поставь громкость {query}','Установи громкость {query}','Сделай громкость {query}'],
  ['usage','system','Нагрузка ПК','Покажи нагрузку ПК','Покажи нагрузку компьютера','Проверь нагрузку ПК'],
  ['progress','system','Состояние загрузок','Проверь состояние загрузок Капри','Что сейчас скачивается'],
  ['files','folders','Файлы в загрузках','Покажи файлы в загрузках','Что в папке загрузок'],
  ['text-search','folders','Поиск текста в файле','Найди текст {query}','Поищи текст {query}','Найди строку {query}'],
  ['sort','folders','Сортировка ярлыков','Отсортируй ярлыки на рабочем столе по играм и программам','Разложи значки на рабочем столе','Отсортируй иконки на столе по программам и играм'],
];
const examples = commands.map(([id,group,,text])=>[group,text.replace('{query}',group==='power'?'15 минут':id==='volume'?'50%':'«ошибка» в файле журнал.txt в документах')]);

function unquote(s) {
  return s.trim().replace(/^(?:"([^"]+)"|«([^»]+)»)$/u, (_, a, b) => a || b);
}
function folder(value) {
  const s = unquote(value.replace(/^(?:папк[уеи]|folder)\s+/iu, ''));
  if (/^(?:рабоч(?:ий|ем|его) стол(?:е|а)?|desktop)$/iu.test(s)) return 'desktop';
  if (/^(?:загруз(?:ки|ках|ок)|downloads)$/iu.test(s)) return 'downloads';
  if (/^(?:документ(?:ы|ах|ов)|documents)$/iu.test(s)) return 'documents';
  if (/^[a-z]:[\\/]/i.test(s) && !/[<>|*?"\x00-\x1f]/.test(s) && !s.slice(2).includes(':')) return s;
  return null;
}
function fileAt(value, source) {
  const name = unquote(value);
  if (source) return {folder:folder(source), name};
  if (/^[a-z]:[\\/]/i.test(name)) return {folder:folder(path.win32.dirname(name)), name:path.win32.basename(name)};
  return {folder:null, name};
}

const numbers = new Map([['одну',1],['одна',1],['две',2]]);
for (const [scale,words] of [
  [1,'ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать'],
  [10,'двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто'],
  [100,'сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот']
]) words.split(' ').forEach((word,i)=>numbers.set(word,scale===1?i:(i+(scale===10?2:1))*scale));

function quantity(raw) {
  if (/^\d+$/.test(raw)) return Number(raw);
  let value=0, limit=1000;
  for (const word of raw.toLowerCase().split(/\s+/)) {
    const n=numbers.get(word);
    if (n==null || n>=limit || (!n && value)) return NaN;
    value+=n;
    limit=n>=100?100:n>=20?10:0;
  }
  return value;
}

function timedPower(what, raw) {
  const time=String(raw || '').toLowerCase().trim().replace(/\s+/g,' ').replace(/^полчаса$/, '30 минут').replace(/^полтора часа$/, '90 минут');
  if (!time || time.length>100 || !['shutdown','restart'].includes(what)) return null;
  const plain=quantity(time);
  if (Number.isFinite(plain)) return powerIntent(what,plain*60);
  const parts=time.split(/(день|дня|дней|час(?:а|ов)?|ч|минут[уы]?|мин|м|секунд[уы]?|сек|с)(?= |$)/u);
  if (parts.pop()!=='') return null;
  let seconds=0, previous=Infinity;
  for(let i=0;i<parts.length;i+=2){
    const unit=parts[i+1], scale=({д:86400,ч:3600,м:60,с:1})[unit[0]];
    const count=parts[i].trim();
    const n=!count && !i && /^(день|час|минуту|секунду)$/.test(unit)?1:quantity(count);
    if (!(n>0) || scale>=previous) return null;
    seconds+=n*scale;
    previous=scale;
  }
  return powerIntent(what,seconds);
}

function volumeStep(text) {
  const match = /^(?:(?:поставь|установи|сделай)\s+)?громкость\s+(?:на\s+)?([\dа-яё ]+?)\s*(?:%|процент(?:а|ов)?)?$/iu.exec(text);
  const level=match && quantity(match[1]);
  if (!Number.isInteger(level) || level>100) return null;
  return {kind:'volume',group:'volume',level};
}

function batchStep(text) {
  const close = /^закрой (браузер|хром|телеграм|телегу|дискорд|блокнот|файрфокс)$/iu.exec(text);
  if (close) return {kind:'close',group:'windows',name:close[1].toLowerCase()};
  if (/^(?:поставь (?:музыку )?на паузу|приостанови музыку|включи музыку|продолжи музыку)$/iu.test(text))
    return {kind:'media',group:'media',action:/пауз|приостанов/i.test(text)?'pause':'play'};
  const volume = volumeStep(text);
  if (volume) return volume;
  const power = /^(выключи|перезагрузи) (?:пк|комп(?:ьютер)?) через (.+)$/iu.exec(text);
  if (power) return timedPower(/выкл/i.test(power[1])?'shutdown':'restart',power[2]);
  const open = /^(?:открой|запусти) ([\p{L}\d][\p{L}\d -]{0,50})$/iu.exec(text);
  if (open) return {kind:'app',group:'apps',name:open[1]};
  return null;
}

function parseQuick(text, graphAction=false) {
  if (typeof text !== 'string' || text.length > 720 || /[\r\n;]/.test(text)) return null;
  const s = text.trim().replace(/^(?:(?:капри|capri|пожалуйста)[,\s]+)+/iu, '')
    .replace(/(?:,\s*пожалуйста)?[.!?]*$/iu, '').trim();
  if (/^(?:отмени|отменить) (?:последн(?:ий|ее) )?(?:перенос|перемещение|переименование|действие|сортировку)(?: файлов| ярлыков)?$/iu.test(s))
    return {group:'folders',kind:'undo'};
  const preset = commands.find(row=>row[3].toLowerCase()===s.toLowerCase());
  if (preset && graphAction) {
    const [id,group] = preset;
    if (id==='cancel') return powerIntent('cancel',0);
    if (['site','play'].includes(id)) return {kind:id,group};
  }
  const parts = s.split(/(?:,\s*(?:и\s+)?|\s+(?:и|потом|затем|далее)\s+)(?=закрой|открой|запусти|поставь|приостанови|включи|продолжи|выключи|перезагрузи|громкость|установи|сделай)/iu);
  if (parts.length > 1 && parts.length <= 6) {
    const steps = parts.map(batchStep);
    if (steps.every(Boolean) && steps.slice(0,-1).every(step=>step.kind!=='power'))
      return {kind:'batch',group:steps[0].group,steps,parts};
  }
  if (/\s(?:потом|затем|после этого|далее|и (?:открой|удали|выключи|перенеси|запусти|покажи))\s/iu.test(s)) return null;
  if (/^(?:(?:покажи|перечисли|какие|список|есть ли|show|list) )?(?:(?:все|мои|активные|текущие|active) )?(?:таймеры|таймеров|таймеры и напоминания|timers)(?: (?:сейчас|активны|остались))?$/iu.test(s))
    return {group:'timer', kind:'timers'};
  if (/^(?:покажи|проверь) (?:состояние |статус |прогресс |активные )?загруз(?:ок|ки|ку)(?: капри| модели)?$/iu.test(s) && !/^покажи загрузки$/iu.test(s))
    return {group:'system',kind:'downloads'};
  const usage = /^(?:(?:покажи|проверь|какая|сколько|check|show) )?(?:(?:сейчас|свободно|занято|загрузка|загрузку|нагрузка|нагрузку|состояние|использование|места на|свободного места на) )?(?:на )?(пк|системы|cpu|gpu|ram|озу|оперативной памяти|памяти|память|процессор[а]?|цп|видеокарт[аыу]|диск[ае]?)(?: ([a-z]):?)?(?: сейчас)?$/iu.exec(s);
  if (usage && s.includes(' ') && !/^(?:видеокарта|оперативной памяти)$/iu.test(s))
    return {group:'system', kind:'usage', drive:usage[2]?.toUpperCase()};
  if (/^(?:отсортируй|рассортируй|разложи|сгруппируй) (?:все )?(?:ярлыки|иконки|значки) (?:на рабочем столе|на столе|с рабочего стола)(?: (?:по|на|в папки) (?:игр(?:ам|ы) и программ(?:ам|ы)|программ(?:ам|ы) и игр(?:ам|ы)))?$/iu.test(s))
    return {group:'folders', kind:'sort', folder:'desktop'};
  const listing = /^(покажи файлы|покажи содержимое|список файлов|открой|открыть|open|list files)(?: в| на)? (.+)$/iu.exec(s);
  if (listing && folder(listing[2])) {
    const opening = /^(?:отк|open)/iu.test(listing[1]);
    if (opening && !/^(?:папку|folder) /iu.test(listing[2]) && /[\\/].+\.[^\\/]+$/u.test(listing[2])) return null;
    return {group:'folders',kind:opening?'folder':'list',folder:folder(listing[2])};
  }
  const volume = volumeStep(s);
  if (volume) return volume;
  const find = /^(?:найди|поищи) (?:текст|строку) («[^»]+»|"[^"]+"|.+?) в файле ("[^"]+"|«[^»]+»|.+?)(?: (?:в|на) (.+))?$/iu.exec(s);
  if (find) {
    const ref = fileAt(find[2],find[3]);
    const needle = unquote(find[1]);
    if (!needle.trim() || (find[3] && !ref.folder)) return null;
    return {group:'folders',kind:'text-search',needle,...ref};
  }
  const move = /^(?:перенеси|перемести|move) (?:файл |file )?(.+?)(?: (?:из|с|from) (.+?))? (?:в|на|to) (.+)$/iu.exec(s);
  if (move && folder(move[3])) return {group:'folders', kind:'move', ...fileAt(move[1],move[2]), target:folder(move[3])};
  const rename = /^(?:переименуй|rename) (?:файл |file )?(.+?) (?:в|to) (.+?)(?: (?:в|на|in|on) (.+))?$/iu.exec(s);
  if (rename) return {group:'folders', kind:'rename', ...fileAt(rename[1],rename[3]), target:unquote(rename[2])};
  return null;
}

function timerSummary(cfg, now = Date.now()) {
  const labels = {shutdown:'Выключение', restart:'Перезагрузка', timer:'Таймер', reminder:'Напоминание'};
  const items = timers.list(cfg, now);
  if (!items.length) return 'Активных таймеров нет.';
  const lines = items.slice(0, 10).map(item => {
    const seconds = Math.ceil((item.at - now) / 1000);
    return (item.text || labels[item.kind]).slice(0, 80) + ' — через ' +
      (seconds >= 60 ? Math.floor(seconds/60) + ' мин ' : '') + seconds % 60 + ' с';
  });
  if (items.length > lines.length) lines.push('Ещё ' + (items.length - lines.length) + ' в очереди.');
  return lines.join('\n');
}

async function usage(drive, health) {
  const sample = () => os.cpus().reduce((sum, {times}) => ({
    idle:sum.idle + times.idle, total:sum.total + Object.values(times).reduce((a,b)=>a+b,0)
  }), {idle:0,total:0});
  const before = sample();
  const cached = health();
  const root = drive ? drive + ':\\' : path.parse(os.homedir()).root;
  const [disk] = await Promise.all([fs.statfs(root).catch(()=>null), new Promise(r=>setTimeout(r, cached ? 180 : 400))]);
  const after = sample();
  const cpu = after.total > before.total ? Math.round(100*(1-(after.idle-before.idle)/(after.total-before.total))) : null;
  const gpu = (health() || cached)?.gpu;
  const gb = n => (n / 2**30).toFixed(1);
  const pct = n => Number.isFinite(n) && n >= 0 && n <= 100 ? n+'%' : 'нет данных';
  return 'ЦП ' + pct(cpu) + ' · GPU ' + pct(gpu) + '\nОЗУ ' + gb(os.totalmem()-os.freemem()) + ' из ' +
    gb(os.totalmem()) + ' ГБ\nДиск ' + root + (disk ? ' свободно ' + gb(disk.bavail*disk.bsize) + ' из ' + gb(disk.blocks*disk.bsize) + ' ГБ' : ' нет данных');
}

function powerIntent(what, seconds) {
  if (what === 'cancel') return {group:'power', kind:'power',what,seconds:0};
  if (!['shutdown','restart'].includes(what) || !Number.isSafeInteger(seconds) || seconds<30 || seconds>315360000) return null;
  return {group:'power',kind:'power',what,seconds};
}

async function performQuick(intent, {load, getPath, openPath, health, planner, ask, signal, ledger, goal, power, downloads, resolveApp, closeApp, media, volume, launchApp, site}) {
  const allowed = () => {
    const cfg = load();
    return cfg.pcControl !== false && (intent.steps || [intent]).every(step=>cfg.localCommands?.enabled?.[step.group] !== false);
  };
  const blocked = {ok:false, text:'Управление ПК или эта группа команд отключена в настройках.'};
  if (!allowed()) return blocked;
  const task = ledger.begin(goal, '', 'local');
  const stage = (phase, waiting = false) => {
    task.status = waiting ? 'waiting' : 'running';
    task.phase = phase;
    ledger.publish();
  };
  const cancel = {ok:false, cancelled:true, text:'Отменено. Файлы не меняла.'};
  const run = async () => {
    signal.throwIfAborted();
    if (intent.kind === 'site') {
      const ok = await site('https://example.org');
      return {ok:!!ok,acknowledged:true,text:ok?'Передала ссылку браузеру.':'Не удалось открыть сайт.'};
    }
    if (intent.kind === 'volume') {
      const state = await volume(intent.level);
      const ok = state?.level===intent.level;
      return {ok,text:ok?'Громкость '+state.level+'%':'Не удалось подтвердить громкость.'};
    }
    if (intent.kind==='play') {
      const ok = await media(intent.kind);
      return {ok:!!ok,acknowledged:true,text:ok?'Команда передана плееру.':'Плеер недоступен.'};
    }
    if (intent.kind === 'batch') {
      const {steps,parts} = intent;
      const labels = [...parts];
      for (const [index,step] of steps.entries()) {
        if (step.kind !== 'close' && step.kind !== 'app') continue;
        step.target = await resolveApp(step.kind,step.name);
        if (!step.target) return {ok:false,text:'Уточни приложение для шага «'+parts[index]+'».'};
        labels[index] = (step.kind==='close'?'Закрыть ':'Открыть ')+step.target.name;
      }
      task.plan = labels.map(text=>({text,status:'pending'}));
      stage('Ожидаю подтверждения',true);
      if (await ask({kind:'question',text:'Выполнить по порядку?\n'+labels.join('\n')}) !== true || signal.aborted)
        return {ok:false,cancelled:true,text:'Отменено. Команды не выполнялись.'};
      const lines = [];
      let acknowledged = false;
      for (const [index,step] of steps.entries()) {
        if (signal.aborted || !allowed()) return {ok:false,changed:index,text:[...lines,'Остановлено.'].join('\n')};
        task.plan[index].status = 'running';
        stage(labels[index]);
        let result;
        try {
          if (step.kind==='power') result = await runPower(step,true);
          if (step.kind==='close') result = {ok:(await closeApp(step.target.name)).closed===true,text:'Закрыто '+step.target.name};
          if (step.kind==='media') result = {ok:await media(step.action),acknowledged:true,text:'Отправлена команда '+(step.action==='pause'?'паузы':'воспроизведения')};
          if (step.kind==='volume') {
            const state = await volume(step.level);
            result = {ok:state?.level===step.level,text:'Громкость '+step.level+'%'};
          }
          if (step.kind==='app') {
            const state = await launchApp(step.target);
            result = {ok:['running','alreadyRunning'].includes(state.status),text:'Открыто '+step.target.name};
          }
        } catch { result = {ok:false}; }
        task.plan[index].status = result.ok ? 'done' : 'blocked';
        if (!result.ok) return {ok:false,changed:index+Number(result.changed||0),text:[...lines,'Не подтверждено: '+labels[index]+'. Остановлено.'].join('\n')};
        acknowledged ||= result.acknowledged;
        lines.push(result.text);
      }
      return {ok:true,acknowledged,text:lines.join('\n')};
    }
    if (intent.kind === 'power') return runPower(intent,false);
    async function runPower(intent, approvedBatch) {
      const {what,seconds} = intent;
      const label = what === 'shutdown' ? 'Выключение' : 'Перезагрузка';
      const delay = seconds % 60 === 0 ? seconds / 60 + ' мин' : seconds + ' с';
      if (what !== 'cancel' && !approvedBatch) {
        stage('Ожидаю подтверждения', true);
        const approved = await ask({kind:'question',text:label+' ПК через '+delay+'?'});
        if (approved !== true || signal.aborted) return {ok:false,cancelled:true,text:'Отменено. Команду не отправляла.'};
        if (!allowed()) return blocked;
      }
      stage('Жду ответа Windows');
      const accepted = await power(what,seconds);
      if (accepted !== true) return {ok:false,text:what==='cancel'?'Windows не подтвердила отмену. Таймер может остаться активным.':'Windows не подтвердила команду.'};
      const timer = timers.activePower(load());
      if (what === 'cancel') return timer ? {ok:false,text:'Запись о таймере осталась в очереди.'} : {ok:true,text:'Windows подтвердила отмену.'};
      if (!timer || timer.what !== what || timer.at - timer.made !== seconds*1000)
        return {ok:false,changed:1,text:'Windows приняла команду, но таймер в очереди не подтверждён.'};
      return {ok:true,text:label+' ПК через '+delay+'. Таймер в очереди.'};
    }
    if (intent.kind === 'timers') return {ok:true, text:timerSummary(load())};
    if (intent.kind === 'downloads') {
      const active = downloads().filter(d=>d && !['done','error','end'].includes(d.phase));
      const text = active.map(d=>(d.phase === 'unpack' ? 'Распаковка ' : 'Загрузка ') +
        (d.name || d.id) + (d.total && Number.isFinite(d.pct) ? ' · '+d.pct+'%' : '')).join('\n');
      return {ok:true,text:text || 'У Капри нет активных загрузок.'};
    }
    if (intent.kind === 'usage') return {ok:true, text:await usage(intent.drive, health)};
    if (intent.kind === 'folder') {
      const dir = path.isAbsolute(intent.folder) ? intent.folder : getPath(intent.folder);
      if (!(await fs.stat(dir)).isDirectory()) return {ok:false,text:'Указанный путь не является папкой.'};
      signal.throwIfAborted();
      const error = await openPath(dir);
      return error ? {ok:false,text:'Не удалось открыть папку.'} : {ok:true,acknowledged:true,text:'Передала проводнику путь ' + dir};
    }
    if (!intent.folder && intent.kind !== 'undo') {
      if (intent.kind !== 'text-search') return {ok:false, text:'Укажи папку исходного файла или его полный путь.'};
      const choices = {'Рабочий стол':'desktop', 'Загрузки':'downloads', 'Документы':'documents'};
      stage('Выбор папки', true);
      const answer = await ask({kind:'choice',text:'В какой папке искать ' + intent.name + '?',options:Object.keys(choices),allowText:false});
      if (!Object.hasOwn(choices,answer)) return cancel;
      intent = {...intent,folder:choices[answer]};
    }
    if (!allowed()) return blocked;
    stage('Проверяю папку');
    const preview = await planner.prepare(intent);
    if (!preview.planId) return preview;
    try {
      signal.throwIfAborted();
      task.plan = [{text:'Проверить файлы',status:'done'}, {text:'Подтвердить план',status:'running'}, {text:'Выполнить и проверить',status:'pending'}];
      stage('Ожидаю подтверждения', true);
      const approved = await ask({kind:'file_plan', text:preview.text});
      if (approved !== true || signal.aborted) return cancel;
      if (!allowed()) return blocked;
      task.plan[1].status = 'done';
      task.plan[2].status = 'running';
      stage('Выполняю и проверяю');
      const result = await planner.execute(preview.planId, {signal,allowed});
      task.plan[2].status = result.verified ? 'done' : 'blocked';
      return {...result,ok:result.ok === true && result.verified === true};
    } finally { planner.cancel(preview.planId); }
  };
  let result;
  try { result = await run(); }
  catch { result = signal.aborted ? {ok:false,cancelled:true,text:'Остановлено.'} : {ok:false,text:'Не удалось проверить результат локальной команды.'}; }
  task.status = result.cancelled ? 'cancelled' : result.ok ? (result.acknowledged ? 'answered' : 'completed') : result.changed ? 'unverified' : 'failed';
  for (const step of task.plan) if (step.status === 'running') step.status = 'blocked';
  task.ended = Date.now();
  task.phase = '';
  task.message = result.text.slice(0,600);
  const verified = task.status === 'completed';
  task.steps.push({id:1,tool:'local_'+intent.kind,label:goal,status:result.ok?'done':task.status,at:task.started,ok:result.ok,verified});
  if (verified) task.verifiedBy = [1];
  ledger.publish();
  return result;
}

module.exports = {parseQuick, powerIntent, timedPower, commands, examples, timerSummary, usage, performQuick};
