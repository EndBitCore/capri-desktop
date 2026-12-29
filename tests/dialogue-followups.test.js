const test=require('node:test'),assert=require('node:assert/strict');
const {isContextualFollowup,followupHint}=require('../src/main/dialogue-context');
const {boundContext}=require('../src/main/request-budget');
const history=[{role:'system',content:'role'},{role:'user',content:'Как пересказать видео?'},{role:'assistant',content:'Есть сервис для пересказа видео, попробуй такой.'},{role:'user',content:'И какой же.'}];
const {taskIntent,shouldUseAgent}=require('../src/main/task-intent');
test('a clarification fragment continues the immediately pending action and retains its target',()=>{
 const before=[{role:'user',content:'удали seiren'},{role:'assistant',content:'Уточните, что вы имеете в виду: игру, файл или что-то ещё?'},{role:'user',content:'программу'}];
 const intent=taskIntent('программу',before);
 assert.equal(intent.followUp,true);assert.equal(intent.actionRequired,true);assert.equal(intent.mutationRequired,true);assert.equal(intent.research,false);
 assert.match(intent.request,/удали seiren/);assert.match(intent.request,/Уточнение пользователя: программу/);
 assert.equal(shouldUseAgent(intent,{tools:false,chatty:true}),true);
 const second=[...before,{role:'assistant',content:'Какое именно приложение выбрать?'},{role:'user',content:'Serein'}];
 assert.match(taskIntent('Serein',second).request,/удали seiren\nУточнение пользователя: программу\nУточнение пользователя: Serein/);
});

test('clarification recovery never revives a cancelled, completed or unrelated task',()=>{
 const previous=[{role:'user',content:'удали seiren'},{role:'assistant',content:'Какую программу вы имеете в виду?'}];
 for(const answer of ['отмена','не надо','спасибо','почему?','найди рецепт торта','расскажи о музыке'])assert.equal(taskIntent(answer,[...previous,{role:'user',content:answer}]).followUp,false,answer);
 assert.equal(taskIntent('программу',[]).actionRequired,false);
 assert.equal(taskIntent('программу',[previous[0],{role:'assistant',content:'Готово. Какую программу открыть дальше?'}]).actionRequired,false);
 assert.equal(taskIntent('программу',[...previous,{role:'user',content:'поговорим о погоде'},{role:'assistant',content:'Какую погоду предпочитаешь?'}]).actionRequired,false);
 assert.equal(taskIntent('да',[...previous,{role:'user',content:'не надо'},{role:'assistant',content:'Отменено. Поговорим о другом?'},{role:'user',content:'да'}]).actionRequired,false);
 const replacement=taskIntent('открой блокнот',[...previous,{role:'user',content:'открой блокнот'}]);
 assert.equal(replacement.request,'открой блокнот');assert.equal(replacement.followUp,false);
});
test('short follow-ups keep the preceding topic rather than starting a dictionary lookup',()=>{
 for(const text of ['И какой же.','Ну какой и пересказчик.','Какой именно?','Подробнее'])assert.equal(isContextualFollowup(text,history),true,text);
 const hint=followupHint('И какой же.',history);assert.match(hint,/пересказа видео/);assert.match(hint,/Do not define/);
 for(const text of ['Какая погода завтра?','Найди сервис для видео в интернете','Открой блокнот'])assert.equal(isContextualFollowup(text,history),false,text);
 assert.equal(isContextualFollowup('И какой же.',[]),false);
});
test('a tiny context budget does not erase the immediately preceding exchange',()=>{
 const before=JSON.stringify(history);
 const result=boundContext(history,[],1);
 assert.ok(result.messages.includes(history[1]));assert.ok(result.messages.includes(history[2]));assert.equal(result.messages.at(-1),history[3]);
 assert.equal(JSON.stringify(history),before);
});

test('natural requests activate PC tools while local questions use observation',()=>{
 for(const goal of ['Мне нужно открыть блокнот','Помоги найти файл на диске D:','Тогда покажи мой рабочий стол']){
  const intent=taskIntent(goal);
  assert.equal(intent.actionRequired,true,goal);
  assert.equal(shouldUseAgent(intent,{tools:true}),true,goal);
 }
 for(const goal of ['Что грузит процессор?','Скажи, сколько свободного места на диске?']){
  const intent=taskIntent(goal);
  assert.equal(intent.localDiagnostics,true,goal);
  assert.equal(intent.actionRequired,false,goal);
  assert.equal(shouldUseAgent(intent,{tools:true,chatty:true}),true,goal);
  assert.equal(shouldUseAgent(intent,{tools:true,enabled:false}),false,goal);
 }
 for(const goal of ['Что такое процессор?','Какой процессор купить?','Давай поговорим о дисках','Не открывай блокнот']){
  assert.equal(shouldUseAgent(taskIntent(goal),{tools:true}),false,goal);
 }
});

test('a refusal cannot reactivate a previous command or notebook tools',()=>{
  const history = [{role:'user',content:'Открой блокнот'}, {role:'assistant',content:'Какой блокнот?'}];
  for (const text of ['Не открывай блокнот', 'Пожалуйста, не удаляй заметку', "Don't delete notes"]) {
    const intent = taskIntent(text,history);
    assert.equal(intent.actionRequired,false);
    assert.equal(shouldUseAgent(intent,{tools:true}),false);
  }
});

test('tool rounds retain the prior assistant answer that resolves a short request',()=>{
 const {compact}=require('../src/main/agent-context');
 const dialogue=[
  {role:'system',content:'Rules'},
  {role:'user',content:'Old topic'},
  {role:'assistant',content:'x'.repeat(10000)},
  {role:'user',content:'Какой файл сохранить?'},
  {role:'assistant',content:'Итоговый файл — report.md.'},
  {role:'user',content:'Тогда сохрани его.'},
 ];
 const messages=[...dialogue];
 for(let i=0;i<6;i++){
  messages.push({role:'assistant',content:'',tool_calls:[{id:String(i)}]});
  messages.push({role:'tool',tool_call_id:String(i),content:'x'.repeat(2500)});
 }
 const result=compact(messages,[],2500,dialogue.length);
 assert.deepEqual(result.slice(0,4),[dialogue[0],...dialogue.slice(-3)]);
 assert.equal(result.at(-1),messages.at(-1));
 for(const message of result.filter(item=>item.role==='tool')){
  assert.ok(result.some(item=>item.tool_calls?.some(call=>call.id===message.tool_call_id)));
 }
});
