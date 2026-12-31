'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {TaskHarness,TaskLedger}=require('../src/main/task-harness');
const {Extensions}=require('../src/main/extensions');
const tools=['create_file','read_file','list_folder','open_app','list_open_apps','set_volume','search_internet','read_webpage','run_command','install_app'].map(name=>({type:'function',function:{name,parameters:{type:'object',properties:{}}}}));
function make(extra={}) {const ctl=new AbortController();const ext={tools:x=>x,list:()=>({skills:[],plugins:[]}),enabled:()=>true,skill:()=>({text:'skill'})};const h=new TaskHarness({goal:'Проверь файл',model:'fixture',provider:'capri',signal:ctl.signal,abort:()=>ctl.abort(),extensions:ext,ledger:new TaskLedger(null),runTool:async()=>({ok:true}),confirm:async()=>true,choose:async ask=>ask.options[1],capabilities:async()=>({ok:true,hearing:{ready:false}}),...extra});h.configure(tools);return h;}

test('direct PC commands expose compact tools and retain verification',async()=>{
 const h=make({goal:'Open Calculator'});
 assert.ok(h.tools.some(t=>t.function.name==='open_app'));
 assert.ok(!h.tools.some(t=>t.function.name==='run_command'));
 assert.ok(h.prompt().length<2000);
 const action=await h.run('open_app',{name:'Calculator'});
 assert.equal((await h.run('finish_task',{success:true,summary:'Opened',verifiedBy:[action.agentStep]})).ok,false);
 const observation=await h.run('list_open_apps');
 assert.equal((await h.run('finish_task',{success:true,summary:'Opened',verifiedBy:[observation.agentStep]})).ok,true);
});

test('dependent changes require a plan before running a tool, and duplicate moves are stopped',async()=>{
 let calls=0;
 const h=make({goal:'Проверь файл и переименуй его',runTool:async()=>{calls++;return {ok:true,verified:true};}});
 h.configure([...tools,{type:'function',function:{name:'move_file',parameters:{type:'object',properties:{}}}}]);
 const args={from:'a.txt',to:'b.txt'};
 assert.match((await h.run('move_file',args)).error,/plan_task/);
 assert.equal(calls,0);
 await h.run('plan_task',{steps:[{text:'Переименовать и проверить',status:'running'}]});
 const done=await h.run('move_file',args);
 assert.equal(done.ok,true);
 assert.equal((await h.run('move_file',args)).duplicate,true);
 assert.equal(calls,1);
 assert.equal(h.task.steps[0].verified,true);
});

test('a multi-step plan cannot finish on inspection or skip checking the previous change',async()=>{
 const h=make({goal:'Проверь файл и удали программу'});
 const read=await h.run('read_file',{path:'one.txt'});
 assert.equal((await h.run('finish_task',{success:true,summary:'OK',verifiedBy:[read.agentStep]})).ok,false);
 await h.run('plan_task',{steps:[{text:'Проверить',status:'running'}]});
 await h.run('open_app',{name:'App'});
 assert.match((await h.run('install_app',{name:'Sample'})).error,/проверь результат/);
 await h.run('list_folder',{path:'Desktop'});
 assert.match((await h.run('install_app',{name:'Sample'})).error,/проверь результат/);
 await h.run('list_open_apps');
 assert.equal((await h.run('install_app',{name:'Sample'})).ok,true);
});

test('desktop note commands load note tools and verify writes without creating loose files',async()=>{
 const {taskIntent}=require('../src/main/task-intent');
 const names=['list_notes','read_note','save_note','delete_note'];
 for(const goal of ['Запиши в заметки купить молоко','Добавь в заметку Покупки чай','Удали заметку Покупки','Create a note Shopping']){
  const intent=taskIntent(goal);assert.equal(intent.toolRelevant,true,goal);assert.equal(intent.mutationRequired,true,goal);assert.equal(intent.artifact,false,goal);
  const h=make({goal});h.configure([...tools,...names.map(name=>({type:'function',function:{name,parameters:{type:'object',properties:{}}}}))]);
  for(const name of names)assert.ok(h.tools.some(t=>t.function.name===name),goal+': '+name);
  await h.run('save_note',{title:'Shopping',text:'Tea'});const observed=await h.run('read_note',{id:'fixture'});
  assert.equal((await h.run('finish_task',{success:true,summary:'Saved',verifiedBy:[observed.agentStep]})).ok,true);
 }
 assert.equal(taskIntent('Что у меня в заметках?').toolRelevant,true);
 assert.equal(taskIntent('Найди заметку Покупки').research,false);
});

test('empty file search ends with the clarification question, not task failure', async () => {
 const question='Какой файл нужно найти?';
 const h=make({goal:'Найди файл',runTool:async()=>({ok:false,needsClarification:true,error:'Не указаны слова для поиска.',question})});
 h.configure([...tools,{type:'function',function:{name:'find_files',parameters:{type:'object',properties:{}}}}]);
 await h.run('find_files',{});
 assert.equal(h.complete('Не удалось выполнить поиск.'),question);
});
test('drafting a prompt about files or apps stays a chat response', () => {
 const {taskIntent}=require('../src/main/task-intent');
 for(const goal of [
  'привет, тут гемини и чат гпт не могут придумать нормальный дизайн для хранилища файлов как deskbox в твой интерфейс. накидай промпт для сохранения визуала интерфейса который уже сделан и в его подобии сделать хранилище',
  'Напиши промпт для создания приложения и папки с файлами',
  'Write a prompt to create a desktop app and delete files',
 ]) {
  const intent=taskIntent(goal);
  assert.equal(intent.actionRequired,false,goal);
  assert.equal(intent.artifact,false,goal);
  const h=make({goal});
  assert.equal(h.complete('Вот промпт: ...'),'Вот промпт: ...');
 }
 assert.equal(taskIntent('Напиши промпт и сохрани его в файл prompt.txt').actionRequired,true);
});

test('automatic harness verifies after mutation, preserves plan and rejects false completion',async()=>{
 const h=make();await h.run('plan_task',{steps:[{text:'Создать',status:'running'},{text:'Проверить',status:'pending'}]});
 await h.run('create_file',{path:'a'});assert.equal((await h.run('finish_task',{success:true,summary:'Done',verifiedBy:[1]})).ok,false);
 const read=await h.run('read_file',{path:'a'});
 assert.equal((await h.run('finish_task',{success:true,summary:'Проверено',verifiedBy:[read.agentStep]})).ok,true);assert.ok(h.task.plan.every(s=>s.status==='done'));assert.equal(h.complete('old draft'),'Проверено');assert.equal(h.task.status,'completed');
});
test('declined action prevents alternative mutations and never becomes completed',async()=>{
 let executed=0;const h=make({runTool:async()=>{executed++;return{ok:false,error:'the user said no'};}});await h.run('create_file',{path:'a'});await h.run('enable_tools',{group:'system'});const r=await h.run('run_command',{command:'anything'});assert.equal(r.declined,true);assert.equal(executed,1);h.complete('Сделано');assert.equal(h.task.status,'failed');
});
test('specialists load on demand; choice returns selected value, not consent boolean',async()=>{
 const h=make();assert.ok(!h.tools.some(t=>t.function.name==='read_webpage'));await h.run('enable_tools',{group:'web'});assert.ok(h.tools.some(t=>t.function.name==='read_webpage'));assert.equal((await h.run('ask_choice',{question:'Куда?',options:['Документы','Рабочий стол']})).choice,'Рабочий стол');
});

test('a question about current CPU use exposes diagnostics on the first round',()=>{
 const h=make({goal:'Что грузит процессор?'});
 h.configure(require('../src/main/pctools').TOOLS);
 assert.ok(h.tools.some(tool=>tool.function.name==='diagnose_pc'));
 assert.equal(h.intent.actionRequired,false);
 assert.equal(h.task,null);
});

test('clarification waits for a real free-text reply and keeps it separate from consent and evidence',async()=>{
 let answer,executed=0;
 const h=make({goal:'удали seiren',choose:request=>{assert.equal(request.allowText,true);assert.deepEqual(request.options,[]);return new Promise(resolve=>answer=resolve);},runTool:async()=>{executed++;return {ok:true};}});
 const pending=h.run('ask_user',{question:'Вы имеете в виду установленную программу или файл?'});
 assert.equal(h.task.status,'waiting');assert.equal(executed,0);assert.equal(h.task.steps.length,0);
 answer('программу');const result=await pending;
 assert.equal(result.answer,'программу');assert.equal(h.task.status,'running');assert.equal(executed,0);assert.deepEqual(h.task.clarifications,[{question:'Вы имеете в виду установленную программу или файл?',answer:'программу'}]);
 assert.equal((await h.run('finish_task',{success:true,summary:'Удалено',verifiedBy:[]})).ok,false);
 const cancelled=make({choose:async()=>null});assert.equal((await cancelled.run('ask_user',{question:'Какой файл?'})).declined,true);
 assert.equal((await cancelled.run('create_file',{path:'a'})).declined,true);
});

test('deletion discovers installed-program tools immediately and inventory cannot count as a mutation',async()=>{
 const h=make({goal:'удали seiren'});h.configure(require('../src/main/pctools').TOOLS);
 for(const name of ['list_installed_apps','uninstall_app','ask_user'])assert.ok(h.tools.some(t=>t.function.name===name),name);
 const inventory=await h.run('list_installed_apps',{query:'seiren'});
 assert.equal(h.task.steps.at(-1).observation,true);
 assert.equal((await h.run('finish_task',{success:true,summary:'Удалено',verifiedBy:[inventory.agentStep]})).ok,false);
 const bin=make({goal:'удали файл'});bin.configure(require('../src/main/pctools').TOOLS);await bin.run('enable_tools',{group:'files'});
 const read=await bin.run('recycle_bin',{action:'list'});assert.equal(bin.task.steps.at(-1).observation,true);
 assert.equal((await bin.run('finish_task',{success:true,summary:'Удалено',verifiedBy:[read.agentStep]})).ok,false);
});

test('screen, keyboard, clipboard, download and program requests all enter the action loop',()=>{
 const {taskIntent}=require('../src/main/task-intent');
 for(const goal of ['нажми кнопку Пуск','напечатай привет в блокноте','прокрути страницу','вставь текст в окно','скачай файл по ссылке','uninstall Serein','remove Example','запомни мой любимый цвет']){
  const intent=taskIntent(goal);assert.equal(intent.actionRequired,true,goal);assert.equal(intent.mutationRequired,true,goal);
 }
 for(const goal of ['прочитай файл Desktop/note.txt','можешь проверить интернет','read the selected file']){
  const intent=taskIntent(goal);assert.equal(intent.actionRequired,true,goal);assert.equal(intent.mutationRequired,false,goal);
 }
});
test('successful plugin execution reports its result without claiming independent verification',async()=>{
 const ext={tools:x=>[...x,{type:'function',function:{name:'ext_game_open',parameters:{type:'object',properties:{}}}}],list:()=>({skills:[],plugins:[{id:'game',name:'Game',enabled:true,builtin:false}]}),enabled:()=>true,run:async()=>({ok:true,message:'Игра открывается'})};
 const h=make({goal:'открой Game',extensions:ext});
 const result=await h.run('ext_game_open',{});
 assert.equal(result.ok,true);
 assert.equal(h.complete(''),'Плагин сообщил: Игра открывается');
 assert.equal(h.task.status,'answered');
});
test('network checks get the real diagnostic tool, and named plugins load on the first turn',()=>{
 const ext={tools:all=>[...all,{type:'function',function:{name:'ext_weather_run',parameters:{type:'object',properties:{}}}}],list:()=>({skills:[],plugins:[{id:'weather',name:'Погода',enabled:true,builtin:false}]}),enabled:()=>true};
 const h=make({goal:'проверь интернет',extensions:ext});
 h.configure(require('../src/main/pctools').TOOLS);
 assert.ok(h.tools.some(tool=>tool.function.name==='diagnose_pc'));
 const plugin=make({goal:'используй плагин Погода',extensions:ext});
 assert.ok(plugin.tools.some(tool=>tool.function.name==='ext_weather_run'));
});
test('a failed operation informs the model and can be corrected without replaying successes',async()=>{
 const h=make({runTool:async(name,args)=>args.path==='bad'?{ok:false,error:'not found'}:{ok:true,text:'hello'}});const bad=await h.run('read_file',{path:'bad'});assert.match(bad.recovery,/failed/);const good=await h.run('read_file',{path:'good'});assert.equal((await h.run('finish_task',{success:true,summary:'Прочитано',verifiedBy:[good.agentStep]})).ok,true);
});
test('no tool activity means no task and no forced agency for ordinary chat',()=>{const h=make({goal:'Привет'});assert.equal(h.complete('Привет!'),'Привет!');assert.equal(h.task,null);});
test('make a snake gets file tools immediately and cannot complete with zero actions or just a promise',async()=>{
 const h=make({goal:'сделай змейку на рабочий стол'});
 assert.equal(h.intent.artifact,true);assert.equal(h.intent.desktop,true);assert.equal(h.intent.html,true);assert.ok(h.tools.some(t=>t.function.name==='create_file'));
 assert.equal((await h.run('finish_task',{success:true,summary:'Создала',verifiedBy:[]})).ok,false);
 assert.doesNotMatch(h.complete('Готово, создала змейку!'),/Готово|создала/);assert.equal(h.task.status,'failed');
});
test('fictional file creation or reading an unrelated folder cannot verify a generated app',async()=>{
 const h=make({goal:'сделай змейку'});await h.run('create_file',{path:path.join(os.tmpdir(),'capri-artifact-does-not-exist.html'),content:'<script>let a=1;</script>'});
 const read=await h.run('list_folder',{path:'Desktop'});
 assert.equal((await h.run('finish_task',{success:true,summary:'Готово',verifiedBy:[read.agentStep]})).ok,false);
});
test('a poem stays ordinary chat, while a requested saved program is an artifact',()=>{
 const {taskIntent}=require('../src/main/task-intent');assert.equal(taskIntent('напиши стих про ночь').actionRequired,false);assert.equal(taskIntent('создай калькулятор на рабочем столе').artifact,true);assert.equal(taskIntent('сделай змейку и запусти браузер').singleArtifact,false);
 const follow=taskIntent('проверь',[{role:'assistant',content:'Пока не знаю, что нагружает ПК, но могу проверить загрузку системы.'},{role:'user',content:'проверь'}]);
 assert.equal(follow.request,'проверь загрузку системы');assert.equal(follow.followUp,true);
});
test('HTML returned as text recovers into one real file call only for an artifact request',()=>{
 const html='```html\n<!doctype html><html><head><title>Snake</title></head><body><canvas></canvas><script>let score=0;</script></body></html>\n```';
 const h=make({goal:'сделай змейку на рабочий стол'});const calls=h.recoverCalls(html);assert.equal(calls.length,1);assert.equal(calls[0].name,'create_file');assert.ok(JSON.parse(calls[0].arguments).path.endsWith('Snake.html'));assert.equal(h.recoverCalls(html).length,0);assert.equal(make({goal:'Объясни HTML'}).recoverCalls(html).length,0);
});
test('HTML checker catches a truncated script and invalid inline JavaScript without executing it',async()=>{
 const docs=require('../src/main/docs');assert.equal((await docs.check({language:'html',code:'<script>let a = ;</script>'})).ok,false);assert.equal((await docs.check({language:'html',code:'<script>let a=1;'})).ok,false);assert.equal((await docs.check({language:'html',code:'<canvas></canvas><script>window.fixture=1;</script>'})).ok,true);
});
test('a real saved and browser-verified app completes even if model forgot checklist bookkeeping',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-artifact-test-'));assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep));
 const file=path.join(dir,'snake.html');let repairs=0;
 try{
  const h=make({goal:'сделай змейку',runTool:async(name,args)=>{fs.writeFileSync(args.path,args.content);return {ok:true,saved:args.path};},preview:async f=>fs.readFileSync(f,'utf8').includes('wrong')?{ok:false,errors:['canvas missing']}:{ok:true,errors:[]},repair:async()=>{repairs++;return {find:'wrong',replace:'game'};}});
  await h.run('plan_task',{steps:[{text:'Создать игру',status:'pending'},{text:'Проверить',status:'pending'}]});
  const result=await h.run('create_file',{path:file,content:'<html><body><canvas id="game"></canvas><script>document.getElementById("wrong").getContext("2d");</script></body></html>'});
  assert.equal(repairs,1);assert.equal(result.verification.runtime_checked,true);assert.equal(result.verification.repairs,1);assert.equal(h.finished.autoArtifact,true);assert.ok(h.task.plan.every(s=>s.status==='done'));h.complete('');assert.equal(h.task.status,'completed');assert.ok(!fs.readFileSync(file,'utf8').includes('wrong'));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('repair agent uses the selected route and returns only an exact code patch',async()=>{
 const {repairPatch}=require('../src/main/artifact-repair');let calls=0;
 const patch=await repairPatch({provider:'fixture-api',model:'chosen',cfg:{},source:'let wrong=1;',errors:['wrong'],onRound:()=>calls++,signal:new AbortController().signal,llm:{chat:async(provider,cfg,request)=>{assert.equal(provider,'fixture-api');assert.equal(request.model,'chosen');assert.equal(request.tools,undefined);return '{"find":"wrong","replace":"right"}';}}});
 assert.deepEqual(patch,{find:'wrong',replace:'right'});assert.equal(calls,1);
});
test('specialist uses the same route, verifies its own work, and does not finish the parent task',async()=>{
 const {runSpecialist}=require('../src/main/specialist');let chosen;
 const llm={chat:async(provider,cfg,request)=>{
  chosen={provider,model:request.model};assert.equal(request.maxSteps,6);assert.ok(!request.tools.some(t=>t.function.name==='delegate_task'));
  request.onRound();assert.equal((await request.runTool('run_command',{})).ok,false);
  const observation=await request.runTool('read_file',{path:'a'});
  assert.equal((await request.runTool('finish_task',{success:true,summary:'Подзадача проверена',verifiedBy:[observation.agentStep]})).ok,true);
  return request.finish();
 }};
 const h=make({provider:'fixture-api',model:'chosen-model',delegate:request=>runSpecialist({llm,cfg:{},provider:'fixture-api',model:'chosen-model',harness:h,signal:h.signal,...request})});
 const result=await h.run('delegate_task',{group:'files',task:'Прочитай файл a'});assert.equal(result.ok,true);assert.deepEqual(chosen,{provider:'fixture-api',model:'chosen-model'});assert.equal(h.finished,null);assert.ok(h.task.specialists.includes('Файлы и документы'));
});
test('extension registry imports disabled skills and plugins, respects toggles, and runs only after approval',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-ext-test-'));assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep));
 try {
  const ext=new Extensions(path.join(dir,'registry'));const examples=ext.examples();
  ext.import('skill',path.join(examples,'SKILL.md'));const skill=ext.list().skills.find(s=>!s.builtin);assert.equal(skill.enabled,false);ext.toggle('skill',skill.id,true);assert.match(ext.skill(skill.id).text,/План дня/);
  // a single Markdown file dropped straight into the skills folder is a skill too (no subfolder needed)
  fs.writeFileSync(path.join(ext.root,'skills','quick.md'),'---\nname: Quick\n---\nDo the quick thing.');assert.ok(ext.list().skills.some(s=>s.id==='quick'&&s.name==='Quick'));assert.match(ext.skill('quick').text,/quick thing/);
  ext.import('plugin',path.join(examples,'hello-plugin'));assert.equal(ext.list().plugins.find(p=>p.id==='hello').enabled,false);ext.toggle('plugin','hello',true);
  const name=ext.tools([])[0].function.name;assert.equal(name,'ext_hello_greet');
  const denied=await ext.run(name,{name:'Capri'},{confirm:async()=>false});assert.equal(denied.declined,true);
  const result=await ext.run(name,{name:'Capri'},{confirm:async()=>true,signal:new AbortController().signal});assert.equal(result.text,'Привет, Capri!');
  ext.toggle('plugin','hello',false);assert.ok(!ext.tools([]).some(tool=>tool.function.name==='ext_hello_greet'));
  ext.toggle('plugin','files',false);assert.ok(!ext.tools(tools).some(t=>t.function.name==='read_file'));
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('extension import rejects invalid manifests before creating an installed entry',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-ext-test-'));assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep));
 try {const source=path.join(dir,'source');fs.mkdirSync(source);fs.writeFileSync(path.join(source,'capri-plugin.json'),JSON.stringify({id:'invalid',command:['node','x.js'],tools:[{name:'bad'}]}));const ext=new Extensions(path.join(dir,'registry'));assert.throws(()=>ext.import('plugin',source),/схема/);assert.equal(ext.list().plugins.filter(p=>!p.builtin).length,0);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('context compaction preserves initial goal and paired recent tool results',()=>{
 const {compact}=require('../src/main/agent-context');const messages=[{role:'system',content:'Rules'},{role:'user',content:'Original goal'}];for(let i=0;i<10;i++)messages.push({role:'assistant',tool_calls:[{id:String(i)}],content:''},{role:'tool',tool_call_id:String(i),content:'x'.repeat(10000)});const kept=compact(messages,[],1500);assert.equal(kept[1].content,'Original goal');for(let i=2;i<kept.length;i++)if(kept[i].role==='tool')assert.ok(kept.slice(0,i).some(m=>m.tool_calls?.some(c=>c.id===kept[i].tool_call_id)));
});


test('successful actions without finish report unverified work instead of no actions', async () => {
 const h=make({goal:'Открой приложение'});
 await h.run('open_app',{name:'Notepad'});
 const line=h.complete('Действий не выполнено.');
 assert.equal(h.task.status,'unverified');assert.match(line,/Не удалось подтвердить результат/);assert.doesNotMatch(line,/Действий не выполнено/);
});

test('a provider failure preserves the fact that some actions already ran', async () => {
  const harness = make({ goal: 'Открой приложение' });
  await harness.run('open_app', { name: 'Notepad' });
  const message = harness.complete('', new Error('Провайдер перегружен.'));
  assert.equal(harness.task.status, 'unverified');
  assert.match(message, /Итог задачи не подтверждён/);
  assert.match(message, /Провайдер перегружен/);
});

test('opening a music video acknowledges the observed action without claiming playback', async () => {
 const h=make({goal:'Включи музыку'});
 const calls=[{name:'play_music',args:{query:'piano'},result:{ok:true,opened_video:true,playing:'Piano',playback_verified:false}}];
 const line=h.quick(calls,()=> 'Открыла ролик Piano.');
 assert.match(line,/Воспроизведение звука не проверено/);
 assert.equal(h.complete(''),line);assert.equal(h.task.status,'answered');
 const failed=make({goal:'Включи музыку'});
 assert.equal(failed.quick([{...calls[0],result:{ok:false,search_opened:true}}],()=> 'Открыла'),null);
});


test('recycle bin commands activate the agent and expose the direct tool immediately', async () => {
 const {taskIntent,shouldUseAgent}=require('../src/main/task-intent');
 for(const goal of ['Очисти, пожалуйста, корзину.', 'Капри, почисти корзину', 'Очистить корзину', 'Empty the recycle bin', 'Clear the trash']) {
  const intent=taskIntent(goal);
  assert.equal(intent.actionRequired,true,goal);
  assert.equal(intent.mutationRequired,true,goal);
  assert.equal(shouldUseAgent(intent,{chatty:true}),true,goal);
  let executed=0;
  const h=make({goal,runTool:async(name,args)=>{executed++;assert.equal(name,'recycle_bin');assert.equal(args.action,'empty');return {ok:true};}});
  h.configure(require('../src/main/pctools').TOOLS);
  assert.ok(h.tools.some(t=>t.function.name==='recycle_bin'),goal);
  assert.equal((await h.run('recycle_bin',{action:'empty'})).ok,true);
  assert.equal(executed,1);
 }
 assert.equal(taskIntent('Как очистить корзину?').actionRequired,false);
});

test('all built-in PC tools remain discoverable through enabled tool groups', () => {
 const {GROUPS}=require('../src/main/extensions');
 const grouped=new Set(Object.values(GROUPS).flatMap(g=>g.tools));
 const missing=require('../src/main/pctools').TOOLS.map(t=>t.function.name).filter(name=>!grouped.has(name));
 assert.deepEqual(missing,[]);
});


test('unsupported success claims never escape after a failed or declined action', async () => {
 for(const result of [{ok:false,error:'not found'}, {ok:false,error:'the user said no'}]) {
  const h=make({goal:'Открой приложение',runTool:async()=>result});
  await h.run('open_app',{name:'missing'});
  assert.doesNotMatch(h.complete('Готово, открыла!'),/Готово|открыла/);
  assert.equal(h.task.status,'failed');
 }
});
test('missing action evidence preserves only the clarification question', () => {
 const h=make({goal:'Открой приложение'});
 assert.equal(h.complete('Уже сделала. Какое приложение открыть?'),'Какое приложение открыть?');
 const other=make({goal:'Открой приложение'});
 assert.doesNotMatch(other.complete('Открыла приложение.'),/Открыла/);
});
test('a negative finish cannot publish a contradictory success claim', async () => {
 const h=make({goal:'Открой приложение'});
 await h.run('finish_task',{success:false,summary:'Готово, открыла!'});
 assert.doesNotMatch(h.complete('Готово, открыла!'),/Готово|открыла/);
});
test('visual questions route to fresh image analysis in both entry points', () => {
 const vm=require('node:vm');
 for(const [file,name] of [['src/renderer/js/chat.js','LOOK_ASK'],['src/main/main.js','SCREEN_WORDS']]) {
  const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const line=source.split('\n').find(line=>line.startsWith(`const ${name} = /`));
  const regex=vm.runInNewContext(line.replace(`const ${name} = `,'').replace(/;$/,''));
  for(const question of ['Что на этом изображении?','Что изображено на картинке?','Опиши это фото','What is in this image?']) assert.ok(regex.test(question),question);
  assert.equal(regex.test('Привет, как дела?'),false);
 }
});


test('failed finish cannot stream a model success claim before finalization', async () => {
 const h=make({goal:'Открой приложение'});
 const result=await h.run('finish_task',{success:false,summary:'Готово, открыла!'});
 const line=h.finish([{name:'finish_task',result}]);
 assert.doesNotMatch(line,/Готово|открыла/);
 assert.match(line,/Не удалось/);
});

test('opening search is verified from navigation, duplicate calls reuse the result and finish without another model round',async()=>{
 let opened=0;const h=make({goal:'открой в интернете',runTool:async()=>{opened++;return {ok:true,opened_url:'https://example.test/search',navigation_verified:true};}});h.configure([{type:'function',function:{name:'web_search'}}]);
 const first=await h.run('web_search',{query:'рецепты приготовления говядины'});const repeated=await h.run('web_search',{query:'  рецепты  приготовления говядины  '});assert.equal(opened,1);assert.equal(repeated.reused,true);assert.equal(repeated.agentStep,first.agentStep);
 const summary=h.finish([{name:'web_search',result:first}]);assert.equal(summary,'Открыла поиск: «рецепты приготовления говядины».');assert.equal(h.complete('Задача не выполнена'),summary);assert.equal(h.task.status,'completed');
 const multi=make({goal:'открой сайт и прочитай статью',runTool:async()=>({ok:true,opened_url:'https://example.test',navigation_verified:true})});multi.configure([{type:'function',function:{name:'open_website'}}]);await multi.run('enable_tools',{group:'web'});await multi.run('open_website',{url:'https://example.test'});assert.equal(multi.finish([]),null);
});

test('delegation is sequential and restores interrupted work without replay', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-ledger-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = path.join(dir, 'tasks.json');
  let calls = 0;
  const h = make({ledger:new TaskLedger(file), delegate:async () => {
    calls++;
    const recovered = new TaskLedger(file).snapshot();
    assert.equal(recovered.running, false);
    assert.equal(recovered.tasks[0].subtasks[0].status, 'interrupted');
    return {ok:false};
  }});
  const args = {group:'files', task:'Read report'};
  const first = h.run('delegate_task', args);
  assert.equal((await h.run('delegate_task', args)).ok, false);
  await first;
  assert.equal(calls, 1);
  assert.equal(new TaskLedger(file).snapshot().tasks[0].subtasks[0].status, 'failed');
});

test('long plans and errors preserve consent and verification in task context', () => {
  const h = make();
  const task = h.ensureTask();
  task.plan = Array.from({length:10}, () => ({text:'x'.repeat(250)}));
  task.steps = Array.from({length:8}, (_, i) => ({id:i+1, tool:'read_file', error:'!'.repeat(450)}));
  task.steps.push({id:9, tool:'read_file', observation:true, ok:true});
  h.denied = true;
  const note = h.stateNote();
  const json = note.slice(note.indexOf('{'));
  assert.ok(json.length <= 2300);
  const state = JSON.parse(json);
  assert.equal(state.denied, true);
  assert.deepEqual(state.verifiedBy, [9]);
  assert.equal(state.steps.at(-1).id, 9);
});

test('resumed task must inspect before editing and specialist tools stay scoped', async () => {
  const h = make({delegate:async ({tools}) => {
    assert.ok(tools.every(t => !['open_app','read_file'].includes(t.function.name)));
    return {ok:false};
  }});
  h.resumeFrom = 'old';
  assert.equal((await h.run('create_file',{path:'report.txt'})).ok,false);
  await h.run('delegate_task',{group:'web',task:'Find documentation'});
  await h.run('read_file',{path:'report.txt'});
  assert.equal((await h.run('create_file',{path:'report.txt'})).ok,true);
});
test('one sensitive action per task, including concurrent attempts and changed explanations',async()=>{
 for(const [name,args] of [['install_app',{name:'VLC'}],['uninstall_app',{id:'demo',name:'VLC'}],['delete_file',{path:'fixture.txt'}],['run_command',{command:'example.exe /demo'}]]){
  let calls=0;
  const h=make({goal:'Установи VLC',runTool:async()=>{calls++;return {ok:true};}});
  h.configure(require('../src/main/pctools').TOOLS);
  await h.run('enable_tools',{group:'system'});
  await h.run('enable_tools',{group:'files'});
  await Promise.all(Array.from({length:5},(_,i)=>h.run(name,{...args,why:String(i)})));
  assert.equal(calls,1,name);
 }
});

test('permission questions are handled by tools, different targets still require separate actions',async()=>{
 let questions=0;
 const h=make({choose:async()=>{questions++;return 'Да';}});
 await h.run('ask_user',{question:'Можно удалить программу?'});
 assert.equal(questions,0);
 const guard=require('../src/main/confirmation-policy').actionGuard();
 for(const path of ['a','b'])assert.equal(guard('delete_file',{path}),undefined);
 assert.equal(guard('delete_file',{path:'a',permanent:true}),undefined);
 assert.equal(guard('delete_file',{path:'a'}).duplicate,true);
});
