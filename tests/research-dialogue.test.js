 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {taskIntent,shouldUseAgent}=require('../src/main/task-intent');
const {searchQuery,followupHint}=require('../src/main/dialogue-context');
const history=[{role:'user',content:'что такое абрамцева сталь'},{role:'assistant',content:'Это якобы особая марка стали с хромом.'},{role:'user',content:'найди её в интернете'}];
test('research is distinct from PC actions and unclear conversation has no tool access',()=>{
 for(const text of ['найди абрамцеву сталь','найди её в интернете','поищи meta ray ban']){const intent=taskIntent(text);assert.equal(intent.research,true);assert.equal(intent.actionRequired,false);assert.equal(shouldUseAgent(intent,{tools:true}),false);}
 for(const text of ['абрамцева сталь','непонятное слово','а что это значит?','мне кажется иначе'])assert.equal(shouldUseAgent(taskIntent(text),{tools:true}),false,text);
 for(const text of ['найди файл на диске D:','найди папку Downloads','открой браузер','что на экране'])assert.equal(shouldUseAgent(taskIntent(text),{tools:true}),true,text);
});
test('pronoun searches use the user topic and never promote an invented assistant fact',()=>{
 assert.equal(searchQuery(history.at(-1).content,history),'абрамцева сталь');assert.match(followupHint(history.at(-1).content,history),/current|context/i);assert.doesNotMatch(searchQuery(history.at(-1).content,history),/хром/);
 assert.equal(searchQuery('найди её в интернете',[]),'');assert.equal(searchQuery('найди другую сталь',history),'другую сталь');
});
test('fallback for providers without tools respects context and exposes actual search errors',async()=>{
 const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');const start=source.indexOf('async function webBefore('),end=source.indexOf('\nlet prewarmAbort',start);const calls=[];let fail=false;const config={load:()=>({webAlways:true,browserOnlySearch:true})};
 const constants=['WEB_ASK','PC_ASK','PERSONAL','SMALL_TALK','NOW_ASK'].map(name=>source.split('\n').find(line=>line.startsWith('const '+name+' ='))).join('\n');
 const context=vm.createContext({llm:{toolsFor:()=>false},require:name=>require('../src/main/'+name.replace('./','')),config,thoughts:{add(){}},conversationOnly:require('../src/main/conversation').conversationOnly,web:{lookup:async query=>{calls.push(query);if(fail)throw Error('CAPTCHA');return {results:[{title:'Observed result',url:'https://example.test'}]};},brief:()=> 'Observed result',sources:()=>[]},setTimeout,clearTimeout});
 const helperStart=source.indexOf('function currentTopicFollowup('),helperEnd=source.indexOf('\nconst PC_ASK',helperStart);
 const run=vm.runInContext(constants+'\n'+source.slice(helperStart,helperEnd)+'\n'+source.slice(start,end)+'\nwebBefore',context),signal=new AbortController().signal;
 await run(null,'абрамцева сталь',signal,[]);await run(null,'что такое абрамцева сталь',signal,[]);assert.equal(calls.length,0);
 const result=await run(null,history.at(-1).content,signal,history);assert.equal(calls[0],'абрамцева сталь');assert.equal(result.text,'Observed result');
 const phone=[{role:'user',content:'Какая сейчас самая свежая версия iPhone?'},{role:'assistant',content:'Я посмотрю.'},{role:'user',content:'И какая же?'}];
 await run(null,phone.at(-1).content,signal,phone);assert.equal(calls.at(-1),'Какая сейчас самая свежая версия iPhone');
 fail=true;const error=await run(null,'найди абрамцеву сталь',signal,[]);assert.match(error.text,/CAPTCHA/);assert.doesNotMatch(error.text,/выполнение задачи/);
 assert.equal(error.searchUnavailable,true);
 assert.deepEqual(Array.from(error.sources),[]);
 context.llm.toolsFor=()=>true;const before=calls.length;await run(null,'найди её в интернете',signal,history);assert.equal(calls.length,before,'A tool-capable model must interpret the dialogue before any search');
 fail=false;
 const recovered=await run(null,'Привет. Расскажи про Глэдос.',signal,[]);
 assert.equal(recovered.text,'Observed result');
 assert.equal(recovered.searchUnavailable,false);
 assert.equal(calls.at(-1),'Глэдос');
 await run(null,'кто такой ивангай',signal,[]);
 assert.equal(calls.at(-1),'ивангай');
 const namedLookups=calls.length;
 await run(null,'Привет. Расскажи про себя.',signal,[]);
 config.load=()=>({chatWeb:false});
 await run(null,'Привет. Расскажи про Глэдос.',signal,[]);
 assert.equal(calls.length,namedLookups);
});

test('clarification waits for a button choice before searching; cancel never searches',async()=>{
 const {dialogueChoice}=require('../src/main/dialogue-choice');const signal=new AbortController().signal;let resolve,searches=0;
 const choices=dialogueChoice({goal:'что такое абрамцева сталь',messages:history,signal,ask:()=>new Promise(r=>resolve=r),lookup:async query=>{searches++;assert.equal(query,'абрамцева сталь');return {text:'Observed search result'};}});
 const pending=choices.runTool('ask_choice',{question:'Как уточнить термин?',options:['Найти в интернете','Уточнить написание']});assert.equal(searches,0);resolve('Найти в интернете');assert.equal((await pending).choice,'Найти в интернете');assert.equal(searches,0);
 const result=await choices.runTool('search_internet',{query:'абрамцева сталь'});assert.equal(result.ok,true);assert.equal(searches,1);
 const cancelled=dialogueChoice({goal:'неясное слово',messages:[],signal,ask:async()=>null,lookup:async()=>{throw Error('Must not search');}});assert.equal((await cancelled.runTool('ask_choice',{question:'Что сделать?',options:['Найти в интернете','Уточнить написание']})).cancelled,true);
 const spelling=dialogueChoice({goal:'неясное слово',messages:[],signal,ask:async()=> 'Уточнить написание',lookup:async()=>{throw Error('Must not search');}});assert.equal((await spelling.runTool('ask_choice',{question:'Что сделать?',options:['Найти в интернете','Уточнить написание']})).choice,'Уточнить написание');
});

test('language settings keep the latest request last so search evidence reaches its context',()=>{
 const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');const start=source.indexOf('      const languageNote ='),end=source.indexOf('      const latestUser =',start);
 const messages=[{role:'system',content:'Role'},{role:'user',content:'найди рецепт торта'},{role:'user',content:'надо впн скачать'}];
 for (const voice of [false, true]) {
  const context=vm.createContext({messages,voice,cfg:{lang:'ru'},resolveLang:()=> 'ru'});
  vm.runInContext(source.slice(start,end),context);assert.equal(context.messages.at(-1).content,'надо впн скачать');assert.equal(context.messages[0].role,'system');assert.match(context.messages[0].content,/Selected response language: ru/);
  assert.equal(context.messages[0].content.includes('microphone transcript'), voice);
  assert.equal(searchQuery(context.messages.at(-1).content,context.messages),'надо впн скачать');
 }
});

test('research uses the model query, then reads a returned source, and preserves sources',async()=>{
 const {dialogueChoice}=require('../src/main/dialogue-choice');const queries=[],read=[],events=[];const signal=new AbortController().signal;
 const research=dialogueChoice({goal:'найди её в интернете',allowSearch:true,signal,ask:async()=>{throw Error('Clear intent should not ask');},lookup:async query=>{queries.push(query);return {text:'Search evidence',sources:[{url:'https://example.test/steel',title:'Steel'}]};},read:async url=>{read.push(url);return {url,title:'Document',text:'Verified page text'};},onResult:(name,result)=>events.push({name,result})});
 assert.deepEqual(queries,[]);assert.equal((await research.runTool('search_internet',{query:'её'})).ok,false);
 assert.equal((await research.runTool('search_internet',{query:'Абрамцева сталь происхождение названия'})).ok,true);assert.deepEqual(queries,['Абрамцева сталь происхождение названия']);
 assert.equal((await research.runTool('read_webpage',{url:'https://invented.test'})).ok,false);assert.equal(read.length,0);
 const page=await research.runTool('read_webpage',{url:'https://example.test/steel'});assert.equal(page.text,'Verified page text');assert.equal(events.at(-1).result.sources[0].url,'https://example.test/steel');
 assert.equal((await research.runTool('search_internet',{query:'Абрамцева сталь происхождение названия'})).ok,false);assert.equal(queries.length,1);
});
test('an unclear term cannot search without permission and a declined search stays declined',async()=>{
 const {dialogueChoice}=require('../src/main/dialogue-choice');const flow=dialogueChoice({goal:'непонятное слово',signal:new AbortController().signal,lookup:async()=>{throw Error('Must not search');},ask:async()=> 'Не искать'});
 assert.equal((await flow.runTool('search_internet',{query:'непонятное слово'})).ok,false);
 await flow.runTool('ask_choice',{question:'Что сделать?',options:['Найти в интернете','Не искать']});assert.equal((await flow.runTool('search_internet',{query:'непонятное слово'})).ok,false);
});

test('polite and subjectless search requests stay research and refer to the previous exchange',()=>{
 for(const text of ['можешь найти в интернете?','Капри, можешь найти в браузере?','ты можешь найти в интернете?','could you find it online?']){
  const intent=taskIntent(text,history);assert.equal(intent.research,true,text);assert.equal(intent.actionRequired,false,text);assert.equal(shouldUseAgent(intent,{tools:true}),false,text);
 }
 const text='можешь найти в интернете?';const dialogue=[...history.slice(0,2),{role:'user',content:text}];assert.match(followupHint(text,dialogue),/абрамцева сталь/);assert.equal(searchQuery(text,dialogue),'абрамцева сталь');
 const local=taskIntent('можешь найти файл на диске D:?');assert.equal(local.actionRequired,true);assert.equal(local.research,false);
});

test('background music preflight stays independent of API keys and provider tool support', async () => {
 const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');
 const start=source.indexOf('      const musicRequest = userContent.split(');
 const end=source.indexOf('      const state = readMemory();',start);
 assert.ok(start>=0&&end>start);
 for(const provider of ['openai','anthropic','custom','ollama']) {
  const calls=[];
  const context=vm.createContext({cfg:{provider,pcControl:true},userContent:'включи какую нибуть спокойную музыку',handled:false,
   analysisOnly:false,attached:[],messages:[],
   require:name=>require('../src/main/'+name.replace('./','')),resolveLang:()=> 'ru',turnMood:{},abort:new AbortController(),
   launch:{youtube:async query=>{calls.push(query);return {matched:true,title:'Weightless',artist:'Marconi Union',url:'https://www.youtube.com/watch?v=UfcAVejslrU'};}},
   llm:{chat:()=>assert.fail('Music must not require an API request')},
  });
  const run=vm.runInContext('(async()=>{'+source.slice(start,end)+'})',context);
  const result=await run();
  assert.equal(result.ok,true,provider);assert.match(result.text,/Weightless/);assert.equal(calls.length,1);
 }
});

test('opening the previous track reaches the chosen browser without a model round', async () => {
 const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');
 const start=source.indexOf('      const musicRequest = userContent.split(');
 const end=source.indexOf('      const state = readMemory();',start);
 const request='открой эту песню в системном браузере';
 const calls=[];
 const context=vm.createContext({cfg:{pcControl:true},userContent:request,handled:false,analysisOnly:false,attached:[],
  messages:[{role:'assistant',content:'[Песня](https://youtu.be/abcdefghijk)'},{role:'user',content:request}],
  require:name=>require('../src/main/'+name.replace('./','')),resolveLang:()=> 'ru',turnMood:{},abort:new AbortController(),
  launch:{youtube:async (query, _signal, options)=>{calls.push([query,options.destination,options.autoplay]);return {matched:true,url:query};}},
 });
 const result=await vm.runInContext('(async()=>{'+source.slice(start,end)+'})',context)();
 assert.deepEqual(calls,[['https://www.youtube.com/watch?v=abcdefghijk','system',false]]);
 assert.equal(result.direct,true);
 assert.match(result.text,/Открыла/);
});
