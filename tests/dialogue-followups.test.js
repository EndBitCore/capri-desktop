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
