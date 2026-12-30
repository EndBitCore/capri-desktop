'use strict';
// Offline renderer smoke test. Uses disposable state and never starts models or PC tools.
// Run: node_modules/electron/dist/electron.exe scripts/check-ui.js
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-ui-'));
app.setPath('userData', temp);
app.disableHardwareAcceleration();
const errors = [];
const state = {
  lang: 'ru', version: '0.9.33', provider: 'capri', platform: 'win32', customUrl: '',
  providers: [{ id: 'capri', label: 'Capri', local: true }, { id: 'chatgptplan', label: 'ChatGPT', plan: true }], model: 'Local model', models: ['Local model'],
  local: [], brain: 'off', missing: [], downloading: null,
  capri: { visible: true, wander: true, possess: true, pcControl: true, fullAccess: false },
  device: { pick: 'auto', now: '', own: true, speed: 'fast' }, dl: { items: [] }, reminders: [], notes: [],
  more: { motion: 'full', chatEffort: 'basic', theme: 'nightcity', scale: .6, fps: '60', rest: 'corner',
    replyLen: 'normal', chatMemory: 20, memorySteps: [10,20,40], chatIdle: 60, lang: 'ru',
    langs: [{ id: 'ru', name: 'Русский', english: 'Russian' }], assistants: [], shortcuts: {}, quickBinds: [],
    role: '', character: '', personality: 'capri', dialogStyle: 'neutral', adultMode: true, allowSwearing: true,
    answerCheck: true, talkCheck: false, screens: 1 },
  hearing: { listen: 'off', micId: '', model: 'gigaam3', using: '', models: { gigaam3: false }, sens: 'normal', pause: .7, gate: 0, boost: 100, clean: true, barge: 'clear' },
  watch: { see: 'asked', hands: true, commentary: 'off', commentEvery: 45, visionModel:'', visionModels:[{name:'Heretic',ready:true},{name:'No-projector',ready:false}] }, voice: { on: false, model: 's2.1-pro', lang: 'auto', smooth: true },
};
const history = [
  { role: 'user', content: 'Проверь режимы и настройки ответа.', t: 1 },
  { role: 'assistant', content: 'Быстрый — краткий ответ. Базовый — баланс. Тяжёлый — больше контекста и проверка. Мат и 18+ настраиваются независимо.', t: 2 },
];
ipcMain.handle('mf:state', () => state);
let chosenCodexModel;
ipcMain.handle('mf:codexAccount', () => ({status:'connected', maskedEmail:'te•••@example.com',
  plan:'plus', usage:[{minutes:300,used:87,resetsAt:Math.floor(Date.now()/1000)+3600},{minutes:10080,used:29}],
  models:[{id:'one',label:'One',isDefault:true},{id:'two',label:'Two'},
    ...Array.from({length:7},(_,i)=>({id:'extra-'+i,label:'Extra '+i, isDefault:false}))]}));
ipcMain.handle('mf:act', (_event, action, arg) => {
  if (action === 'codexModel') chosenCodexModel = arg;
  if (action === 'set') {state.more[arg.key] = arg.value;if(arg.key==='micBoost')state.hearing.boost=arg.value;}
  if (action === 'toggle') state.capri[arg.key] = Boolean(arg.on);
  return { ok: true, state };
});
for (const [channel, value] of Object.entries({
  'local-agent:state': { running: false, tasks: [] }, 'mf:chatHistory': history,
  'mf:threads': { active: 'preview', threads: [{ id: 'preview', title: 'Проверка Capri', count: 2, updated: Date.now() }] },
  'mf:thoughts': [], 'mf:thinking': null, 'mf:heardLog': [], 'extensions:list': { skills: [{ id: 'sample', name: 'Проверка скилла', description: 'Инструкция для задачи', builtin: true, enabled: true }], plugins: [{ id: 'system', name: 'Система', description: 'Встроенные инструменты', builtin: true, enabled: true },{id:'capri-checkers-plugin',name:'Шашки с Capri',enabled:true,builtin:false,view:true,tools:[],viewSize:{width:600,height:620}}] },
})) ipcMain.handle(channel, () => value);
ipcMain.handle('code:generate', (_event, request) => ({code:'console.log("hello");',model:request.model}));
ipcMain.on('mf:ready', event => event.sender.send('mf:visible'));


ipcMain.handle('browser:action',()=>({url:'',title:'Browser',downloads:'C:/Users/Test/Downloads'}));

let browserOpens=0,explorerOpens=0;ipcMain.handle('browser:open',()=>{browserOpens++;return true;});ipcMain.handle('explorer:open',()=>{explorerOpens++;return true;});
ipcMain.handle('backpack:state',()=>({tabs:[],items:[{id:'prompt',kind:'text',name:'Запись.txt',text:'Проверь этот промпт',tags:[],created:Date.now(),bytes:36}],watch:true}));
let backpackOpens = 0;
ipcMain.handle('backpack:openWindow',()=>{backpackOpens++;return true;});
ipcMain.handle('backpack:timer',()=>[]);
ipcMain.handle('backpack:diskUsage',()=>({}));
ipcMain.handle('backpack:windowControl',()=>true);
ipcMain.handle('backpack:notes',()=>[]);
ipcMain.handle('backpack:action',(_event,action,input)=>({ok:true,item:action==='take'?{id:input.id,kind:'text',text:'Проверь этот промпт'}:undefined}));
ipcMain.handle('mf:threadNew',()=>({active:'new',threads:[]}));
let sentFiles = [];
ipcMain.handle('mf:chatSend',(_event,text,files)=>{sentFiles=files;history.push({role:'user',content:text,t:Date.now()});return false;});
app.on('window-all-closed',()=>{});
ipcMain.handle('files:icon',()=> '');
 let rewinds=0;ipcMain.handle('mf:chatRewind',(_e,index,thread)=>{assert.equal(thread,'preview');rewinds++;return {history:history.slice(0,index)};});
const picked = [{path:'C:/fixture/photo.png',name:'photo.png',kind:'image',size:'83 KB'},{path:'C:/fixture/movie.mp4',name:'movie.mp4',kind:'video',size:'2 MB'},{path:'C:/fixture/notes.txt',name:'notes.txt',kind:'text',size:'1 KB'}];
ipcMain.handle('mf:fileInfo',()=>picked.slice(2));
ipcMain.handle('mf:pickFiles',()=>picked.slice(0,2));
ipcMain.handle('mf:fileThumbnail',()=> 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=');
history.push({role:'user',content:'Фото\n\n(Files: C:/fixture/photo.png (image, 83 KB))',t:3});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1120,height:880,show:false,webPreferences:{preload:path.join(__dirname,'../src/mainframe-preload.js'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 win.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message,event.sourceId,event.lineNumber);});
 await win.loadFile(path.join(__dirname,'../src/renderer/mainframe.html'));
 const js=c=>win.webContents.executeJavaScript(c),wait=ms=>new Promise(r=>setTimeout(r,ms));await wait(900);
 const mic=await js(`(async()=>{
   const original=window.AudioContext, devices=navigator.mediaDevices;
   const test=document.getElementById('mic-test');
   let stopped=0,closed=0,resolve;
   const stream={getTracks:()=>[{stop(){stopped++;}}]};
   const node={connect(){return node},gain:{},frequency:{},fftSize:8,getFloatTimeDomainData(){}};
   window.AudioContext=class {
     createAnalyser(){return node} createGain(){return node} createBiquadFilter(){return node}
     createMediaStreamSource(){return node} async close(){closed++}
   };
   try {
     devices.getUserMedia=async()=>stream;
     await test.onclick();
     await test.onclick();
     devices.getUserMedia=()=>new Promise(r=>{resolve=r});
     const pending=test.onclick();
     Object.defineProperty(document,'hidden',{value:true,configurable:true});
     document.dispatchEvent(new Event('visibilitychange'));
     resolve(stream);
     await pending;
     return {stopped,closed,hidden:document.getElementById('meter').hidden};
   } finally {delete document.hidden;delete devices.getUserMedia;window.AudioContext=original;}
 })()`);
 assert.deepEqual(mic,{stopped:3,closed:2,hidden:true});
 for(let i=0;i<8;i++){if(await js(`Boolean(document.querySelector('#tabs button[data-page="chat"]'))`)){await js(`document.querySelector('#tabs button[data-page="chat"]').click()`);break;}await js(`document.querySelector('#tabs .next').click()`);await wait(100);}
 await wait(400);
 await js(`window.firstTopic=document.querySelector('#c-topics .chat-topic')`);
 win.webContents.send('mf:chat',{live:{text:'Тест потока'}});
 for(let i=0;i<30 && !await js(`document.querySelector('#c-log').textContent.includes('Тест потока')`);i++)await wait(100);
 assert.deepEqual(await js(`({topic:!!firstTopic,reused:firstTopic===document.querySelector('#c-topics .chat-topic'),text:document.querySelector('#c-log').textContent.includes('Тест потока')})`),{topic:true,reused:true,text:true},'streamed text must reuse the conversation list');
 win.webContents.send('mf:chat',{live:{done:true}});
 await wait(150);
 await js(`document.querySelector('#c-attach').click()`);await wait(100);
 assert.equal(backpackOpens,1);assert.equal(explorerOpens,0);
 await js(`document.querySelector('#c-input').value=''`);
 // Native file inputs give Electron real file paths, just like an external drop.
 const fixture=path.join(temp,'drop.txt');fs.writeFileSync(fixture,'example');
 await js(`const input=document.createElement('input');input.type='file';input.id='drop-fixture';input.hidden=true;document.body.append(input)`);
 win.webContents.debugger.attach('1.3');
 const {root:dom}=await win.webContents.debugger.sendCommand('DOM.getDocument');
 const {nodeId}=await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:dom.nodeId,selector:'#drop-fixture'});
 await win.webContents.debugger.sendCommand('DOM.setFileInputFiles',{nodeId,files:[fixture]});
 await js(`const dt=new DataTransfer();dt.items.add(document.getElementById('drop-fixture').files[0]);document.querySelector('.chatpage').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true}));`);
 win.webContents.debugger.detach();await wait(300);
 await js(`document.querySelector('#c-pick-files').click()`);await wait(250);
 assert.equal(await js(`document.querySelectorAll('#c-files .chat-attachment').length`),3);
 assert.equal(await js(`document.querySelectorAll('#c-files .facts,.filecard').length`),0);
 assert.equal(await js(`document.querySelectorAll('#c-files .chat-attachment__preview img').length`),2);
 assert.equal(await js(`getComputedStyle(document.querySelector('#c-files')).display`),'flex');
 await js(`document.querySelector('#c-files .filechip-remove').click()`);assert.equal(await js(`document.querySelectorAll('#c-files .chat-attachment').length`),2);
 await js(`document.querySelector('#c-input').value='Прочитай документ';document.querySelector('#c-form').requestSubmit()`);await wait(200);assert(history.some(m=>m.content==='Прочитай документ'));
 assert.deepEqual(sentFiles,picked.slice(0,2).map(file=>file.path));
 await js(`document.querySelector('.msg.is-user .msg-actions button[title="Изменить с этого сообщения"]').click()`);await wait(100);
 assert.equal(await js(`document.querySelector('#c-input').value`),'Проверь режимы и настройки ответа.');assert.equal(rewinds,0,'Editing must not truncate history before sending');
 await js(`document.querySelector('.msg.is-user .msg-actions button[title="Вернуться к этому сообщению"]').click()`);await wait(100);assert.equal(await js(`document.querySelector('#c-input').value`),'Проверь режимы и настройки ответа.');
 await js(`document.querySelector('#c-input').value='Исправленный вопрос';document.querySelector('#c-form').requestSubmit()`);
 for(let i=0;i<30 && !history.some(m=>m.content==='Исправленный вопрос');i++)await wait(100);
 assert.equal(rewinds,1);assert(history.some(m=>m.content==='Исправленный вопрос'));
 win.webContents.send('mf:chat',{localAgent:{running:true,tasks:[{id:'fixture-task',approval:{id:'fixture-approval',text:'Confirm operation'}}]}});await wait(200);
 assert.equal(await js(`document.querySelector('.chatpage').classList.contains('agent-mode')`),false,'Agent event must not replace the chat');
 assert(await js(`document.querySelector('#c-form').getBoundingClientRect().width>400`),'Chat composer must keep its normal width');
 await js(`document.querySelector('#tabs button[data-page="settings"]').click()`);await wait(350);
 await js(`document.querySelector('.settings-nav-btn[data-group="brain"]').click()`);await wait(350);
 await js(`document.querySelector('#settings-chatgpt-login').click()`);await wait(250);
 assert.equal(await js(`!document.querySelector('#chatgpt-connect-dialog').hidden`),true);
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#chatgpt-connect-quota progress'),meter=>meter.value)`),[13,71]);
 assert.match(await js(`document.querySelector('#chatgpt-connect-quota').textContent`),/Сброс/);
 const capture = async theme => {
   state.more.theme = theme;
   win.webContents.send('mf:changed');
   await wait(450);
   await js(`document.querySelector('#chatgpt-connect-dialog').scrollIntoView({block:'center'})`);
   await wait(450);
   assert.ok(await js(`document.querySelector('#chatgpt-connect-dialog').getBoundingClientRect().height > 0`));
   assert.equal(await js('document.documentElement.dataset.theme'),theme);
   const colors=await js(`['#chatgpt-connect-next','#chatgpt-connect-retry'].map(id=>getComputedStyle(document.querySelector(id)).backgroundColor)`);
   assert.equal(colors.length, 2);
   if (process.env.CAPRI_TEST_PREVIEW) {
     await js(`document.getAnimations().filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).forEach(a=>a.finish())`);
     win.webContents.invalidate();
     await win.webContents.capturePage();
     await wait(160);
     fs.writeFileSync(path.join(process.env.CAPRI_TEST_PREVIEW,theme+'.png'),(await win.webContents.capturePage()).toPNG());
   }
 };
 win.setSize(1100, 850);await wait(350);
 await capture('capri');await capture('nightcity');
 win.setSize(740, 330);await wait(150);
 assert.ok(await js(`(() => {const button=document.querySelector('#chatgpt-connect-retry');button.scrollIntoView({block:'center'});return button.getBoundingClientRect().bottom<=innerHeight;})()`),'Short windows must scroll to the inline controls');
 await js(`document.querySelector('#chatgpt-connect-close').click();document.querySelector('#chatgpt-connect-dialog').parentElement.connectionAnimation?.finish()`);await wait(300);
 await js(`const source=document.querySelector('.engine-controls select');source.value='chatgptplan';source.dispatchEvent(new Event('change'))`);await wait(100);
 await js(`const model=document.querySelectorAll('.engine-controls select')[1];model.value='two';model.dispatchEvent(new Event('change'))`);await wait(150);
 assert.equal(chosenCodexModel,'two');
 assert.equal(await js(`!document.querySelector('#chatgpt-connect-dialog').hidden`),false);
 console.log('Chat attachments UI passed: compact files, thumbnail, remove, send, no action panel.');win.destroy();app.quit();
}).catch(e=>{console.error(e);app.exit(1)});
