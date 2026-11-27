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
  providers: [{ id: 'capri', label: 'Capri', local: true }], model: 'Local model', models: ['Local model'],
  local: [], brain: 'off', missing: [], downloading: null,
  capri: { visible: true, wander: true, possess: true, pcControl: true, fullAccess: false, jealous: false },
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
ipcMain.handle('mf:act', (_event, action, arg) => {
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
ipcMain.handle('mf:threadNew',()=>({active:'new',threads:[]}));
ipcMain.handle('mf:chatSend',(_event,text)=>{history.push({role:'user',content:text,t:Date.now()});return false;});
app.on('window-all-closed',()=>{});
ipcMain.handle('files:icon',()=> '');
 let rewinds=0;ipcMain.handle('mf:chatRewind',(_e,index,thread)=>{assert.equal(thread,'preview');rewinds++;return {history:history.slice(0,index)};});
 ipcMain.handle('mf:pickFiles',()=>[{path:'C:/fixture/photo.png',name:'photo.png',kind:'image',size:'83 KB'},{path:'C:/fixture/notes.txt',name:'notes.txt',kind:'text',size:'1 KB'}]);
ipcMain.handle('mf:fileThumbnail',()=> 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=');
history.push({role:'user',content:'Фото\n\n(Files: C:/fixture/photo.png (image, 83 KB))',t:3});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1120,height:880,show:false,webPreferences:{preload:path.join(__dirname,'../src/mainframe-preload.js'),contextIsolation:true,sandbox:true}});
 await win.loadFile(path.join(__dirname,'../src/renderer/mainframe.html'));
 const js=c=>win.webContents.executeJavaScript(c),wait=ms=>new Promise(r=>setTimeout(r,ms));await wait(900);
 for(let i=0;i<8;i++){if(await js(`Boolean(document.querySelector('#tabs button[data-page="chat"]'))`)){await js(`document.querySelector('#tabs button[data-page="chat"]').click()`);break;}await js(`document.querySelector('#tabs .next').click()`);await wait(100);}
 await wait(400);await js(`document.querySelector('#c-add-media').click()`);await wait(300);
 assert.equal(await js(`document.querySelectorAll('#c-files .filechip').length`),2);
 assert.equal(await js(`document.querySelectorAll('#c-files .facts,.filecard').length`),0);
 assert.equal(await js(`document.querySelectorAll('#c-files .filechip-thumb').length`),1);
 assert.equal(await js(`getComputedStyle(document.querySelector('#c-files')).display`),'flex');
 await js(`document.querySelector('#c-files .filechip-remove').click()`);assert.equal(await js(`document.querySelectorAll('#c-files .filechip').length`),1);
 await js(`document.querySelector('#c-input').value='Прочитай документ';document.querySelector('#c-form').requestSubmit()`);await wait(200);assert(history.some(m=>m.content==='Прочитай документ'));
 await js(`document.querySelectorAll('.msg.is-user .msg-actions button')[1].click()`);await wait(100);
 assert.equal(await js(`document.querySelector('#c-input').value`),'Проверь режимы и настройки ответа.');assert.equal(rewinds,0,'Editing must not truncate history before sending');
 await js(`document.querySelectorAll('.msg.is-user .msg-actions button')[2].click()`);await wait(100);assert.equal(await js(`document.querySelector('#c-input').value`),'Проверь режимы и настройки ответа.');
 await js(`document.querySelector('#c-input').value='Исправленный вопрос';document.querySelector('#c-form').requestSubmit()`);await wait(200);assert.equal(rewinds,1);assert(history.some(m=>m.content==='Исправленный вопрос'));
 win.webContents.send('mf:chat',{localAgent:{running:true,tasks:[{id:'fixture-task',approval:{id:'fixture-approval',text:'Confirm operation'}}]}});await wait(200);
 assert.equal(await js(`document.querySelector('.chatpage').classList.contains('agent-mode')`),false,'Agent event must not replace the chat');
 assert(await js(`document.querySelector('#c-form').getBoundingClientRect().width>400`),'Chat composer must keep its normal width');
 console.log('Chat attachments UI passed: compact files, thumbnail, remove, send, no action panel.');win.destroy();app.quit();
}).catch(e=>{console.error(e);app.exit(1)});