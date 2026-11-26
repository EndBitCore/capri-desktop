const test=require('node:test'),assert=require('node:assert/strict');
const {isContextualFollowup,followupHint}=require('../src/main/dialogue-context');
const {boundContext}=require('../src/main/request-budget');
const history=[{role:'system',content:'role'},{role:'user',content:'Как пересказать видео?'},{role:'assistant',content:'Есть сервис для пересказа видео, попробуй такой.'},{role:'user',content:'И какой же.'}];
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
