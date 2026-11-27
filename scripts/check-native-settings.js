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
  hearing: { listen: 'off', micId: '', model: 'parakeet3', using: '', models: { parakeet3: false }, sens: 'normal', pause: .7, gate: 0, boost: 100, clean: true, barge: 'clear' },
  watch: { see: 'asked', hands: true, commentary: 'off', commentEvery: 45, visionModel:'', visionModels:[{name:'Heretic',ready:true},{name:'No-projector',ready:false}] }, voice: { on: false, model: 's2.1-pro', lang: 'auto', smooth: true },
};
const history = [
  { role: 'user', content: 'Проверь режимы и настройки ответа.', t: 1 },
  { role: 'assistant', content: 'Быстрый — краткий ответ. Базовый — баланс. Тяжёлый — больше контекста и проверка. Мат и 18+ настраиваются независимо.', t: 2 },
];
ipcMain.handle('mf:state', () => state);
ipcMain.handle('mf:act', (_event, action, arg) => {
  if(action==='quickBind'){if(arg.remove)state.more.quickBinds.splice(arg.slot,1);else state.more.quickBinds[arg.slot]={key:arg.key,type:arg.type,value:arg.value};}
  if (action === 'set') {state.more[arg.key] = arg.value;if(arg.key==='micBoost')state.hearing.boost=arg.value;}
  return { ok: true, state };
});
for (const [channel, value] of Object.entries({
  'local-agent:state': { running: false, tasks: [] }, 'mf:chatHistory': history,
  'mf:threads': { active: 'preview', threads: [{ id: 'preview', title: 'Проверка Capri', count: 2, updated: Date.now() }] },
  'mf:thoughts': [{kind:'you',text:history[0].content,t:1},{kind:'tool',text:'search_internet: проверочный запрос',t:2},{kind:'result',text:'Получен ответ инструмента',t:3},{kind:'think',text:'Проверочный черновик модели',t:4}], 'mf:thinking': null, 'mf:heardLog': [], 'extensions:list': { skills: [{ id: 'sample', name: 'Проверка скилла', description: 'Инструкция для задачи', builtin: true, enabled: true }], plugins: [{ id: 'system', name: 'Система', description: 'Встроенные инструменты', builtin: true, enabled: true },{id:'capri-checkers-plugin',name:'Шашки с Capri',enabled:true,builtin:false,view:true,tools:[],viewSize:{width:600,height:620}}] },
})) ipcMain.handle(channel, () => value);
ipcMain.handle('code:generate', (_event, request) => ({code:'console.log("hello");',model:request.model}));
ipcMain.on('mf:ready', event => event.sender.send('mf:visible'));


ipcMain.handle('browser:action',()=>({url:'',title:'Browser',downloads:'C:/Users/Test/Downloads'}));
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1120,height:880,show:true,webPreferences:{offscreen:true,preload:path.join(__dirname,'../src/mainframe-preload.js'),contextIsolation:true,sandbox:true}});
 win.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});await win.loadFile(path.join(__dirname,'../src/renderer/mainframe.html'));const js=code=>win.webContents.executeJavaScript(code),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));await wait(850);
 for(let i=0;i<5;i++){if(await js(`Boolean(document.querySelector('#tabs button[data-page="chat"]'))`)){await js(`document.querySelector('#tabs button[data-page="chat"]').click()`);break;}await js(`document.querySelector('#tabs .next').click()`);await wait(120);}await wait(300);
 assert.equal(await js(`Boolean(document.querySelector('.chat-thoughts'))`),true);
 await js(`document.querySelector('.chat-thoughts summary').click()`);await wait(250);assert.equal(await js(`document.querySelector('.chat-thoughts').open`),true);assert(await js(`document.querySelector('.chat-thoughts pre').getBoundingClientRect().height>0`));
 assert.match(await js(`document.querySelector('.chat-thoughts').textContent`),/Черновик модели/);
 await fs.promises.writeFile(path.join(temp,'thoughts.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 for(let attempt=0;attempt<5;attempt++){if(await js(`Boolean(document.querySelector('#tabs button[data-page="settings"]'))`)){await js(`document.querySelector('#tabs button[data-page="settings"]').click()`);break;}await js(`document.querySelector('#tabs .next').click()`);await wait(220);}await wait(450);
 assert.equal(await js(`document.querySelector('[data-page="settings"]').hidden`),false);
 const categories=await js(`Array.from(document.querySelectorAll('#settings-sections button')).map(b=>b.querySelector('b').textContent)`);
 for(const name of categories){await js(`Array.from(document.querySelectorAll('#settings-sections button')).find(b=>b.querySelector('b').textContent===${JSON.stringify(name)}).click()`);await wait(40);assert(await js(`document.documentElement.scrollWidth<=innerWidth`),name);const missing=await js(`Array.from(document.querySelectorAll('.settings-content section:not([hidden]) input[type=range]')).filter(e=>!e.closest('.native-range')).length`);assert.equal(missing,0,name);}
 const pick=async name=>{await js(`Array.from(document.querySelectorAll('#settings-sections button')).find(b=>b.querySelector('b').textContent.includes(${JSON.stringify(name)})).click()`);await wait(80);};
 await pick('Экран и руки');await js(`Array.from(document.querySelectorAll('#hands .switch')).find(e=>e.textContent.includes('Поиск в личном браузере')).click()`);await wait(80);assert.equal(state.more.browserOnlySearch,true);
 await pick('Клавиши');
 for(let i=0;i<7;i++){await js(`Array.from(document.querySelectorAll('#m-keys button')).find(b=>b.textContent.includes('Добавить бинд')).click()`);await wait(60);}
 assert.equal(await js(`document.querySelectorAll('.quick-bind').length`),7);
 await js(`window.row=document.querySelector('.quick-bind');window.kind=row.querySelector('select');kind.value='action';kind.dispatchEvent(new Event('change'))`);await wait(80);assert.equal(state.more.quickBinds[0].value,'browser');
 await js(`document.querySelector('.quick-bind button[title="Удалить бинд"]').click()`);await wait(80);assert.equal(state.more.quickBinds.length,6);
 await fs.promises.writeFile(path.join(temp,'bindings.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 await pick('Капри и облик');await fs.promises.writeFile(path.join(temp,'behaviour.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 const before=await js(`Array.from(document.querySelectorAll('#m-habits .switch')).find(e=>e.textContent.includes('Музыкальный мини-плеер')).querySelector('input').checked`);
 await js(`Array.from(document.querySelectorAll('#m-habits .switch')).find(e=>e.textContent.includes('Музыкальный мини-плеер')).click()`);await wait(80);assert.equal(state.more.browserMiniPlayer,!before);
 await pick('Голос и слух');const disabled=await js(`document.querySelector('.settings-content input[data-key=micBoost]')===null`);
 if(!disabled){await js(`window.range=document.querySelector('.settings-content input[data-key=micBoost]');window.valueBefore=Number(range.value);range.closest('.native-range').querySelector('button:last-child').click()`);await wait(80);assert(await js(`Number(document.querySelector('.settings-content input[data-key=micBoost]').value)>valueBefore`));}
 await fs.promises.writeFile(path.join(temp,'hearing.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());win.setSize(720,850);await wait(150);assert(await js(`document.documentElement.scrollWidth<=innerWidth`));await fs.promises.writeFile(path.join(temp,'narrow.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 assert.deepEqual(errors,[]);win.destroy();console.log('Native settings passed: all categories, shared ranges, switches, saved values and narrow layout. Screenshots: '+temp);app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
