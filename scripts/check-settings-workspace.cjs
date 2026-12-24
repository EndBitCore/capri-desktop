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
const workflowRegistry = new (require('../src/main/extensions').Extensions)(path.join(temp, 'extensions'));
const workflowPlugins = workflowRegistry.list().plugins.filter(plugin => plugin.workflow);
ipcMain.handle('extensions:toggle', (_event, {kind,id,enabled}) => {
  const result = workflowRegistry.toggle(kind,id,enabled);
  const entry = workflowPlugins.find(plugin => plugin.id === id);
  if (entry) entry.enabled = enabled;
  return result;
});
async function capture(win, name) {
  if (process.argv.includes('--no-screenshots')) return;
  await fs.promises.writeFile(path.join(temp, name), (await win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })).toPNG());
}
const errors = [];
const state = {
  lang: 'ru', version: '0.9.33', provider: 'capri', platform: 'win32', customUrl: '',
  providers: [{ id: 'capri', label: 'Capri', local: true }], model: 'Local model', models: ['Local model'],
  local: [], brain: 'off', missing: [], downloading: null,
  capri: { visible: true, wander: true, possess: true, pcControl: true, fullAccess: false, jealous: false },
  device: { pick: 'auto', now: '', own: true, speed: 'fast' }, dl: { items: [] }, reminders: [], notes: [],
  more: { motion: process.argv.includes('--workflows') ? 'reduced' : 'full', chatEffort: 'basic', theme: process.env.CAPRI_UI_THEME || 'nightcity', scale: .6, fps: '60', rest: 'corner',
    replyLen: 'normal', chatMemory: 20, memorySteps: [10,20,40], chatIdle: 60, lang: 'ru',
    langs: [{ id: 'ru', name: 'Русский', english: 'Russian' }], assistants: [], shortcuts: {}, quickBinds: [],
    role: '', character: '', dialogStyle: 'capri', adultMode: true, allowSwearing: true,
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
  if(action==='quickBind'){if(arg.remove)state.more.quickBinds.splice(arg.slot,1);else state.more.quickBinds[arg.slot]={key:arg.key,type:arg.type,value:arg.value};}
  if (action === 'set') {
    if (!require('../src/main/settings-contract').acceptsSetting(arg.key,arg.value)) return {ok:false,error:'Invalid setting: '+arg.key,state};
    if(arg.key==='fishVoiceChoice')state.voice.choice=arg.value;
    if(arg.key==='listen')state.hearing.listen=arg.value;
    if(arg.key==='wakeWords')state.hearing.wakeWords=arg.value;
    if(arg.key==='outputDeviceId')state.hearing.outputDeviceId=arg.value;
    if(arg.key==='micId')state.hearing.micId=arg.value;
    state.more[arg.key] = arg.value;if(arg.key==='micBoost')state.hearing.boost=arg.value;}
  return { ok: true, state };
});
for (const [channel, value] of Object.entries({
  'local-agent:state': { running: false, tasks: [] }, 'mf:chatHistory': history,
  'mf:threads': { active: 'preview', threads: [{ id: 'preview', title: 'Проверка Capri', count: 2, updated: Date.now() }] },
  'mf:thoughts': [{kind:'you',text:history[0].content,t:1},{kind:'tool',text:'search_internet: проверочный запрос',t:2},{kind:'result',text:'Получен ответ инструмента',t:3},{kind:'think',text:'Проверочный черновик модели',t:4}], 'mf:thinking': null, 'mf:heardLog': [], 'extensions:list': { skills: [{ id: 'sample', name: 'Проверка скилла', description: 'Инструкция для задачи', builtin: true, enabled: true }], plugins: [{ id: 'system', name: 'Система', description: 'Встроенные инструменты', builtin: true, enabled: true },{id:'capri-checkers-plugin',name:'Шашки с Capri',enabled:true,builtin:false,view:true,tools:[],viewSize:{width:600,height:620}}] },
})) ipcMain.handle(channel, () => channel === 'extensions:list' ? {...value,plugins:[...value.plugins,...workflowPlugins]} : value);
ipcMain.handle('code:generate', (_event, request) => ({code:'console.log("hello");',model:request.model}));
ipcMain.on('mf:ready', event => event.sender.send('mf:visible'));

async function checkCapriControls(win, js, wait) {
 const selector = '[data-page="settings"] button[data-group="look"]';
 await js(`document.querySelector('#home-open-keys').click()`);
 assert.equal(await js(`document.querySelector('.page[data-page="settings"]').hidden`), false);
 assert.equal(await js(`document.querySelector('#settings-sections .on').dataset.group`), 'sys');
 win.webContents.send('mf:goto', 'downloads');
 await wait(50);
 await js(`document.querySelector('#settings-layout-toggle').click()`);
 assert.equal(await js(`document.querySelector('#settings-h-secondary .on').dataset.sub`), 'dl');
 await js(`document.querySelector('#settings-layout-toggle').click(); document.querySelector(${JSON.stringify(selector)}).click()`);
 const bounds = win.getBounds();
 const shape = () => js(`getComputedStyle(document.querySelector('.frame')).clipPath`);
 const nightCity = await shape();
 const theme = `document.querySelector('#m-look .capri-select-trigger')`;
 await js(`${theme}.focus(); ${theme}.click()`);
 assert.equal(await js(`document.querySelector('[role=listbox]:popover-open').children.length`), 2);
 await js(`${theme}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`);
 assert.equal(await js(`document.activeElement === ${theme} && !document.querySelector(':popover-open')`), true);
 for (const id of ['capri', 'nightcity']) {
  await js(`${theme}.click(); document.querySelector('[role=listbox]:popover-open').children[${id === 'capri' ? 0 : 1}].click()`);
  await wait(450);
  assert.equal(await js(`document.documentElement.dataset.theme`), id);
  assert.equal(await shape(), nightCity);
  assert.deepEqual(win.getBounds(), bounds);
 }
 win.setSize(680, 540);
 await wait(100);
 assert.equal(await js(`document.documentElement.scrollWidth <= innerWidth`), true);
 await js(`for (const tab of ['timers', 'main', 'timers']) document.querySelector('#tabs button[data-page="' + tab + '"]').click()`);
 assert.equal(await js(`document.querySelector('.page[data-page="timers"]').hidden`), false);
 assert.equal(await js(`(() => {
   const dial = document.querySelector('.timer-dial'); dial.focus();
   const value = dial.querySelector('.timer-dial-value');
   const [previous, next] = dial.querySelectorAll('.timer-dial-step');
   const initial = value.textContent;
   const expected = next.textContent;
   dial.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true, cancelable: true}));
   const advanced = value.textContent === expected && previous.textContent === initial;
   previous.click();
   return advanced && document.activeElement === dial && dial.querySelector('.timer-dial-value') === value && value.textContent === initial;
 })()`), true);
}


ipcMain.handle('browser:action',()=>({url:'',title:'Browser',downloads:'C:/Users/Test/Downloads'}));
app.on('window-all-closed',()=>{});

const {protocol,net}=require('electron');const {pathToFileURL}=require('url');
protocol.registerSchemesAsPrivileged([{scheme:'capri',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
app.whenReady().then(async()=>{
 state.more.theme='capri';state.provider='deepseek';state.model='deepseek-flash';state.providers=[{id:'deepseek',label:'DeepSeek'}];
 const config=require('../src/main/config');config.save({theme:'capri',capriData:temp,backpackRoot:path.join(temp,'vault')});
 protocol.handle('capri',r=>{const target=path.join(path.resolve(__dirname,'..'),decodeURIComponent(new URL(r.url).pathname));if(!fs.existsSync(target))console.log('missing fixture resource',r.url);return net.fetch(pathToFileURL(target).href);});
 ipcMain.removeHandler('browser:action');ipcMain.removeHandler('mf:state');ipcMain.removeHandler('mf:act');
 const mf=require('../src/main/mainframe');mf.register({state:()=>structuredClone(state),act:async(name,arg)=>{if(name==='set')state.more[arg.key]=arg.value;return null;}});
 const backpack=require('../src/main/backpack');backpack.register();mf.open();
 const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('mainframe')) || BrowserWindow.getAllWindows()[0];
 win.webContents.on('console-message',event=>{if(event.level==='error'||event.level===3)errors.push(event.message);});
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),js=async code=>{try{return await win.webContents.executeJavaScript(code);}catch(e){console.error('expression failed:',code);throw e;}};
 await wait(1800);
 if (process.argv.includes('--window-transitions')) {
   const original = win.getBounds();
   const opacity = () => js("getComputedStyle(document.querySelector('.frame')).opacity");
   assert.equal(await opacity(), '1');
   for (const expanded of [true, false]) {
     const widths = [];
     let paintedFrames = 0;
     const countFrame = () => { paintedFrames++; };
     win.webContents.ipc.on('window:resize-frame-ready', countFrame);
     let sampleOpacity;
     const trackResize = () => {
       widths.push(win.getBounds().width);
       sampleOpacity ??= js("getComputedStyle(document.querySelector('.frame')).opacity");
     };
     win.on('resize', trackResize);
     await js("new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})");

     win.removeListener('resize', trackResize);
     win.webContents.ipc.removeListener('window:resize-frame-ready', countFrame);
     assert.ok(new Set(widths).size >= 3, 'native window passes through intermediate widths');
     assert.ok(paintedFrames >= 5, 'renderer confirms intermediate viewport frames');
     assert.equal(await sampleOpacity, '1');
     assert.equal(await opacity(), '1');
     assert.equal(await js("document.body.classList.contains('workspace-expanded')"), expanded);
   }
   assert.deepEqual(win.getBounds(), original);
   mf.hide();
   await wait(80);
   assert.ok(await js("document.querySelector('.window-red-reveal')"));
   await wait(340);
   assert.equal(win.isVisible(), false);
   mf.open('settings');
   await wait(125);
   assert.ok(await js("document.querySelector('.window-red-reveal')"));
   assert.equal(win.isVisible(), true);
   assert.equal(await opacity(), '1');
   assert.deepEqual(win.getBounds(), original);
   console.log('Settings window passed resize opacity, restore and cached reopen checks.');
   return app.exit(0);
 }
 console.log('boot',await js(`({chip:typeof chip,desktop:typeof capriDesktop,tabs:document.getElementById('tabs').textContent})`));
 assert.ok(await js(`document.querySelector('[data-page="main"] .w-card')`));
 assert.ok(await js(`document.getElementById('crown-model-text').textContent.includes('deepseek-flash')`));
 assert.equal(await js(`document.querySelectorAll('.bar-tools>button').length`),4);
 assert.equal(await js(`document.querySelectorAll('iframe').length`),0);
 assert.equal(await js(`document.querySelectorAll('[data-u]').length`),0);
 assert.equal(await js(`document.querySelector('.timer-dials-widget [data-timer-dial="h"] .timer-dial-step').textContent`),'23');

 assert.equal(await js(`getComputedStyle(document.getElementById('main-tab-pill')).display`),'none');
 const sizes=await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(el=>[el.dataset.wid,el.offsetWidth,el.offsetHeight])`);
 win.setSize(1500,850);await wait(200);
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(el=>[el.dataset.wid,el.offsetWidth,el.offsetHeight])`),sizes);
 win.setSize(980,760);await wait(200);

 // Middle drag moves the native window, including gestures originating in a widget shadow root.
 win.show();win.focus();await wait(100);
 const beforeMove=win.getBounds();
 await js(`document.querySelector('[data-wid="w-note"]').scrollIntoView({block:'center',inline:'nearest'})`);await wait(100);
 const middlePoint=await js(`(()=>{const r=document.querySelector('[data-notes-widget]').shadowRoot.getElementById('compactList').getBoundingClientRect();return {x:Math.round(r.x+25),y:Math.round(r.y+25)};})()`);
 win.webContents.sendInputEvent({type:'mouseMove',x:middlePoint.x,y:middlePoint.y});win.webContents.sendInputEvent({type:'mouseDown',x:middlePoint.x,y:middlePoint.y,button:'middle',clickCount:1});await wait(60);
 // Electron's synthetic mouse input has screenX/screenY=0; provide the screen delta explicitly.
 await js(`document.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,screenX:50,screenY:25,buttons:4,bubbles:true,composed:true}));document.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,button:1,bubbles:true,composed:true}))`);await wait(100);
 win.webContents.sendInputEvent({type:'mouseUp',x:middlePoint.x,y:middlePoint.y,button:'middle',clickCount:1});await wait(100);
 const afterMove=win.getBounds();assert.equal(afterMove.x,beforeMove.x+50);assert.equal(afterMove.y,beforeMove.y+25);assert.equal(afterMove.width,beforeMove.width);
 win.webContents.sendInputEvent({type:'mouseMove',x:middlePoint.x+100,y:middlePoint.y+60});await wait(80);
 assert.deepEqual(win.getBounds(),afterMove,'middle drag ends when the wheel button is released');
 win.setBounds(beforeMove);await wait(100);

 win.show();win.focus();await wait(100);
 const noteRoot=`document.querySelector('[data-notes-widget]').shadowRoot`;
 const compactLayout=await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])`);
 assert.equal(await js(`${noteRoot}.getElementById('widgetCount').textContent`),'0');
 await js(`${noteRoot}.getElementById('compactNewBtn').click()`);await wait(600);
 assert.equal(await js(`${noteRoot}.getElementById('capriWidget').classList.contains('is-expanded')`),true);
 assert.equal(await js(`document.querySelectorAll('.imported-notes-expanded').length`),1);
 assert.ok(await js(`(()=>{const root=document.querySelector('[data-notes-widget]'),card=root.closest('.w-card');return card.parentElement.id==='widgets-grid'&&getComputedStyle(root).position!=='fixed'&&card.offsetWidth>500;})()`),'notes expand inside the board');
 assert.notDeepEqual(await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])`),compactLayout);
 await js(`${noteRoot}.getElementById('noteTitleInput').value='Моя заметка';${noteRoot}.getElementById('noteTitleInput').dispatchEvent(new Event('input'));${noteRoot}.getElementById('noteBodyEditor').innerHTML='<b>Важное</b><div>Вторая строка</div>';${noteRoot}.getElementById('noteBodyEditor').dispatchEvent(new Event('input'))`);await wait(300);
 const savedNotes=await js(`chip.notes('list')`);assert.equal(savedNotes.notes.length,1);assert.match(savedNotes.notes[0].html,/<b>Важное/);
 await js(`${noteRoot}.getElementById('pinNoteBtn').click()`);await wait(200);
 assert.equal((await js(`chip.notes('list')`)).notes[0].pinned,true);
 fs.writeFileSync(path.resolve('notes-editor-preview.png'),(await win.webContents.capturePage()).toPNG());
 await js(`${noteRoot}.getElementById('toggleExpandBtn').click()`);await wait(600);
 assert.equal(await js(`document.querySelectorAll('.imported-notes-expanded').length`),0);
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])`),compactLayout,'collapsing notes restores neighboring panels');
 assert.equal(await js(`${noteRoot}.getElementById('compactList').children.length`),1);
 await js(`${noteRoot}.getElementById('compactNewBtn').click()`);await wait(550);
 await js(`${noteRoot}.getElementById('expandedNewBtn').click()`);await wait(150);
 assert.equal((await js(`chip.notes('list')`)).notes.length,2,'New note reuses the existing empty draft');
 await js(`${noteRoot}.getElementById('deleteNoteBtn').click()`);await wait(150);
 await js(`${noteRoot}.getElementById('deleteNoteBtn').click()`);await wait(150);
 assert.equal((await js(`chip.notes('list')`)).notes.length,0,'deleting the last note leaves no replacement');
 assert.equal(await js(`${noteRoot}.getElementById('noteBodyEditor').textContent`),'');
 assert.equal(await js(`${noteRoot}.querySelector('.editor-well').classList.contains('is-empty')`),true);
 await js(`${noteRoot}.getElementById('expandedNewBtn').click()`);await wait(150);
 await js(`${noteRoot}.getElementById('toggleExpandBtn').click()`);await wait(550);
 await js(`${noteRoot}.querySelector('.note-tile').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-5,clientY:innerHeight-5}))`);await wait(180);
 assert.ok(await js(`(()=>{const m=${noteRoot}.getElementById('contextMenu'),r=m.getBoundingClientRect();return m.matches(':popover-open')&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.left>=0&&r.top>=0;})()`),'context menu uses viewport coordinates in the top layer');
 fs.writeFileSync(path.resolve('notes-context-preview.png'),(await win.webContents.capturePage()).toPNG());
 await js(`${noteRoot}.getElementById('ctxDeleteBtn').click()`);await wait(150);
 assert.equal((await js(`chip.notes('list')`)).notes.length,0);
 await js(`${noteRoot}.getElementById('compactNewBtn').click()`);await wait(550);
 await js(`${noteRoot}.getElementById('noteTitleInput').value='Перетаскиваемая заметка';${noteRoot}.getElementById('noteTitleInput').dispatchEvent(new Event('input'))`);await wait(100);
 await js(`${noteRoot}.getElementById('toggleExpandBtn').click()`);await wait(550);
 await js(`document.querySelector('[data-wid="w-note"]').scrollIntoView({block:'center',inline:'nearest'})`);await wait(100);
 win.show();win.focus();await wait(100);
 const notesDrag=await js(`(()=>{const r=${noteRoot}.querySelector('.drag-dots').getBoundingClientRect();return {x:Math.round(r.x+3),y:Math.round(r.y+3)};})()`);
 win.webContents.sendInputEvent({type:'mouseMove',x:notesDrag.x,y:notesDrag.y});win.webContents.sendInputEvent({type:'mouseDown',x:notesDrag.x,y:notesDrag.y,button:'left',clickCount:1});await wait(60);
 win.webContents.sendInputEvent({type:'mouseMove',x:notesDrag.x+55,y:notesDrag.y+25});await wait(200);
 assert.ok(await js(`(()=>{const ghost=document.querySelector('.widget-drag-ghost'),root=ghost?.querySelector('[data-notes-widget]')?.shadowRoot;return root?.getElementById('compactList').textContent.includes('Перетаскиваемая заметка')&&getComputedStyle(root.getElementById('capriWidget')).visibility==='visible';})()`),'notes content remains visible in the drag preview');
 assert.equal(await js(`getComputedStyle(document.querySelector('.widget-drag-source')).borderTopStyle`),'dashed','notes show their placement outline');
 assert.equal(await js(`getComputedStyle(${noteRoot}.querySelector('.note-tile.is-selected')).boxShadow`),'none');
 fs.writeFileSync(path.resolve('notes-drag-preview.png'),(await win.webContents.capturePage()).toPNG());
 win.webContents.sendInputEvent({type:'mouseUp',x:notesDrag.x+55,y:notesDrag.y+25,button:'left',clickCount:1});await wait(100);
 assert.equal(await js(`document.querySelectorAll('.widget-drag-ghost').length`),0);
 const minuteBefore=await js(`document.querySelector('.timer-dials-widget [data-timer-dial="m"] output').textContent`);
 await js(`document.querySelector('.timer-dials-widget [data-timer-dial="m"]').dispatchEvent(new WheelEvent('wheel',{deltaY:40,bubbles:true,cancelable:true}))`);
 assert.notEqual(await js(`document.querySelector('.timer-dials-widget [data-timer-dial="m"] output').textContent`),minuteBefore);

 await js(`window.workspaceStableNode=document.querySelector('.w-card');window.workspaceStableNode.dataset.stable='yes'`);
 win.webContents.send('mf:changed');await wait(150);
 assert.equal(await js(`document.querySelector('.w-card')===window.workspaceStableNode`),true,'unchanged state must preserve widget DOM');

 assert.equal(await js(`document.querySelectorAll('[data-page="settings"] .workspace-original-settings').length`),0);
 assert.equal(await js(`document.querySelectorAll('[data-wid="w-control"]').length`),0);
 await js(`document.getElementById('widget-menu-button').click()`);
 assert.equal(await js(`document.querySelector('[data-pin-widget="queue"]').checked`),true);
 await js(`document.querySelector('[data-pin-widget="queue"]').click();document.querySelector('[data-pin-widget="queue"]').click()`);
 assert.equal(await js(`document.querySelectorAll('.queue-list').length`),1);
 await js(`document.getElementById('capri-ctx').hidden=true`);
 await js(`document.querySelector('[data-role="launch"]').click()`);await wait(300);
 assert.equal(await js(`chip.timer('list').then(list=>list.length)`),1);
 await js(`document.querySelector('[data-delete-timer]').click()`);await wait(300);
 assert.equal(await js(`chip.timer('list').then(list=>list.length)`),0);


 // Drag the second card before the first: layout and persistence both follow the pointer.
 await js(`document.getElementById('pane-desktop').scrollTop=0;document.querySelector('main').scrollTop=0`);await wait(100);
 const drag=await js(`(()=>{const cards=document.querySelectorAll('#widgets-grid>.w-card'),s=cards[1].querySelector('.w-head').getBoundingClientRect(),t=cards[0].getBoundingClientRect();return {id:cards[1].dataset.wid,x:Math.round(s.x+30),y:Math.round(s.y+8),tx:Math.round(t.x+30),ty:Math.round(t.y+60)};})()`);
 win.show();win.focus();await wait(100);
 win.webContents.sendInputEvent({type:'mouseMove',x:drag.x,y:drag.y});win.webContents.sendInputEvent({type:'mouseDown',x:drag.x,y:drag.y,button:'left',clickCount:1});
 await wait(80);win.webContents.sendInputEvent({type:'mouseMove',x:drag.x-12,y:drag.y+12});await wait(80);win.webContents.sendInputEvent({type:'mouseMove',x:drag.tx,y:drag.ty});await wait(250);
 assert.ok(await js(`document.querySelector('[data-wid="${drag.id}"]').offsetLeft < document.querySelector('[data-wid="w-timer"]').offsetLeft`));
 await js(`window.sourceDuringDrag=document.querySelector('.widget-drag-source');chip.timer('add',{at:Date.now()+2500,text:'Проверка обновления очереди'})`);await wait(1100);
 assert.equal(await js(`window.sourceDuringDrag===document.querySelector('.widget-drag-source') && window.sourceDuringDrag.isConnected`),true,'timer updates must not replace the dragged node');

 win.webContents.sendInputEvent({type:'mouseMove',x:drag.tx,y:730});await wait(350);
 assert.ok(await js(`document.getElementById('pane-desktop').scrollTop>0 || document.querySelector('main').scrollTop>0`),'dragging at the lower edge scrolls the desktop');
 win.webContents.sendInputEvent({type:'mouseUp',x:drag.tx,y:730,button:'left',clickCount:1});await wait(100);
 assert.equal(await js(`document.querySelectorAll('.widget-drag-ghost,.is-drag-over').length`),0);
 await js(`chip.timer('list').then(list=>Promise.all(list.map(t=>chip.timer('remove',{id:t.id}))))`);await wait(1100);

 assert.ok(await js(`JSON.parse(localStorage.getItem('capri.desktop.v1')).widgets.every(w=>w.width>0&&w.height>0)`));
 await js(`document.getElementById('pane-desktop').scrollTop=0;document.querySelector('main').scrollTop=0`);

 await js(`document.querySelector('[data-wid="w-timer"]').scrollIntoView({block:'center'})`);await wait(100);
 const resize=await js(`(()=>{const r=document.querySelector('[data-wid="w-timer"] .edge-se').getBoundingClientRect();return {x:Math.round(r.x+5),y:Math.round(r.y+5)};})()`);
 win.webContents.sendInputEvent({type:'mouseMove',x:resize.x,y:resize.y});win.webContents.sendInputEvent({type:'mouseDown',x:resize.x,y:resize.y,button:'left',clickCount:1});await wait(50);
 win.webContents.sendInputEvent({type:'mouseMove',x:Math.max(10,resize.x-600),y:Math.max(100,resize.y-600)});await wait(100);
 win.webContents.sendInputEvent({type:'mouseUp',x:Math.max(10,resize.x-600),y:Math.max(100,resize.y-600),button:'left',clickCount:1});await wait(100);
 assert.deepEqual(await js(`(()=>{const e=document.querySelector('[data-wid="w-timer"]');return [e.offsetWidth,e.offsetHeight];})()`),[360,300]);
 await js(`document.querySelector('[data-wid="w-timer"]').scrollIntoView({block:'center'})`);await wait(100);
 const grow=await js(`(()=>{const r=document.querySelector('[data-wid="w-timer"] .edge-se').getBoundingClientRect();return {x:Math.round(r.x+5),y:Math.round(r.y+5)};})()`);
 win.show();win.focus();await wait(100);
 win.webContents.sendInputEvent({type:'mouseMove',x:grow.x,y:grow.y});win.webContents.sendInputEvent({type:'mouseDown',x:grow.x,y:grow.y,button:'left',clickCount:1});await wait(50);
 win.webContents.sendInputEvent({type:'mouseMove',x:grow.x+1000,y:grow.y+1000});await wait(100);
 win.webContents.sendInputEvent({type:'mouseUp',x:grow.x+1000,y:grow.y+1000,button:'left',clickCount:1});await wait(100);
 assert.deepEqual(await js(`(()=>{const e=document.querySelector('[data-wid="w-timer"]');return [e.offsetWidth,e.offsetHeight];})()`),[640,520]);
 await js(`document.dispatchEvent(new CustomEvent('capri:navigate',{detail:'vault'}))`);await wait(300);
 await js(`chip.add({text:'Проверка встроенного хранилища',tabId:'main'})`);await wait(600);
 assert.equal(await js(`document.querySelector('.page[data-page="vault"]').hidden`),false);
 assert.ok(await js(`document.getElementById('crown-model-text').textContent.includes('1 чип.')`));
 assert.equal(await js(`document.querySelectorAll('[data-chip-id]').length`),1);
 const fixture=path.join(temp,'image.png');fs.writeFileSync(fixture,require('electron').nativeImage.createFromBitmap(Buffer.alloc(32*32*4,220),{width:32,height:32}).toPNG());
 await js('chip.add({files:'+JSON.stringify([fixture])+',tabId:"main"})');await wait(600);
 assert.ok(await js(`document.querySelector('[data-preview] img')?.naturalWidth>0`));


 fs.writeFileSync(path.resolve('settings-vault-preview.png'),(await win.webContents.capturePage()).toPNG());
 const bounds=win.getBounds();const expanded=await js(`mf.expandWorkspace()`);assert.deepEqual(win.getBounds(),require('electron').screen.getDisplayMatching(bounds).bounds);assert.ok(win.getBounds().width>=bounds.width);assert.ok(win.getBounds().height>bounds.height);assert.equal(expanded.expanded,true);await js(`mf.expandWorkspace()`);assert.deepEqual(win.getBounds(),bounds);
 for(const width of [680,820,980,1280,1600]){
  win.setSize(width,760);await wait(140);
  if(width===680)fs.writeFileSync(path.resolve('settings-header-narrow.png'),(await win.webContents.capturePage()).toPNG());
  assert.ok(await js(`(()=>{const h=document.querySelector('.bar-top').getBoundingClientRect(),t=document.getElementById('tabs').getBoundingClientRect(),tools=document.querySelector('.bar-tools').getBoundingClientRect(),brand=document.querySelector('.bar-brand').getBoundingClientRect();return tools.right<=innerWidth && tools.left>=brand.right && (t.right<=tools.left) && t.bottom<=h.bottom+1;})()`),'header overlap at '+width);
  assert.equal(await js(`parseFloat(getComputedStyle(document.querySelector('#tabs button.tab')).fontSize)`),14.5);
  assert.ok(await js(`document.documentElement.scrollWidth<=innerWidth`));
  if(width===1600)assert.ok(await js(`(()=>{const list=document.getElementById('main-tabs'),last=list.querySelector('.tab:last-child').getBoundingClientRect(),next=document.querySelector('#tabs .key.next').getBoundingClientRect(),prev=document.querySelector('#tabs .key.prev').getBoundingClientRect(),first=list.querySelector('.tab').getBoundingClientRect();return next.left-last.right>=0&&next.left-last.right<16&&first.left-prev.right>=0&&first.left-prev.right<16;})()`),'Q and E stay next to the tabs in a wide window');
 }
 win.setSize(680,760);await wait(150);
 await js(`document.dispatchEvent(new CustomEvent('capri:navigate',{detail:'settings'}))`);await wait(120);
 assert.ok(await js(`(()=>{const list=document.getElementById('main-tabs').getBoundingClientRect(),tab=document.querySelector('#main-tabs .tab[data-page="settings"]').getBoundingClientRect();return tab.left>=list.left-1&&tab.right<=list.right+1;})()`),'selected Settings tab must remain in the horizontal strip');
 win.setSize(980,760);await wait(150);

 await js(`document.dispatchEvent(new CustomEvent('capri:navigate',{detail:'main'}))`);await wait(250);
 fs.writeFileSync(path.resolve('settings-desktop-preview.png'),(await win.webContents.capturePage()).toPNG());
 await js(`document.dispatchEvent(new CustomEvent('capri:navigate',{detail:'settings'}))`);await wait(300);
 assert.equal(await js(`document.querySelector('.page[data-page="settings"]').hidden`),false);

 for(const name of ['look','ears','voice','sys']){
   const exists=await js(`Boolean(document.querySelector('[data-page="settings"] button[data-group="${name}"]'))`);
   if(exists){await js(`document.querySelector('[data-page="settings"] button[data-group="${name}"]').click()`);await wait(100);}
 }
 assert.ok(await js(`Boolean(document.getElementById('model') && document.getElementById('settings-layout-toggle'))`));
 fs.writeFileSync(path.resolve('settings-restored-preview.png'),(await win.webContents.capturePage()).toPNG());
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);
 assert.equal(await js(`document.body.classList.contains('workspace-expanded')`),true);
 assert.equal(await js(`document.querySelectorAll('.workspace-transition-preview').length`),0,'fullscreen snapshot is removed after the transition');
 assert.equal(await js(`document.body.classList.contains('workspace-transitioning')`),false);
 assert.ok(await js(`(()=>{const last=document.querySelector('#main-tabs .tab:last-child').getBoundingClientRect(),next=document.querySelector('#tabs .key.next').getBoundingClientRect();return next.left-last.right>=0&&next.left-last.right<16;})()`),'E stays beside the last tab in fullscreen');
 fs.writeFileSync(path.resolve('settings-fullscreen-preview.png'),(await win.webContents.capturePage()).toPNG());
 assert.equal(await js(`getComputedStyle(document.querySelector('.frame')).clipPath`),'none');
 assert.ok(await js(`(()=>{const r=document.querySelector('.frame').getBoundingClientRect();return Math.abs(r.x)<1 && Math.abs(r.y)<1 && Math.abs(r.width-innerWidth)<1 && Math.abs(r.height-innerHeight)<1;})()`));
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);
 assert.equal(await js(`document.body.classList.contains('workspace-expanded')`),false);

 await js(`document.dispatchEvent(new CustomEvent('capri:navigate',{detail:'main'}))`);await wait(150);
 const beforeNarrow=await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]).sort((a,b)=>a[0].localeCompare(b[0]))`);
 const savedBeforeNarrow=await js(`localStorage.getItem('capri.desktop.v1')`);
 win.setSize(680,650);await wait(200);
 assert.ok(await js(`(()=>{const pane=document.getElementById('pane-desktop'),cards=Array.from(document.querySelectorAll('#widgets-grid>.w-card'));return cards.every(e=>e.offsetLeft>=0&&e.offsetLeft+e.offsetWidth<=pane.clientWidth)&&cards.every((a,i)=>cards.slice(i+1).every(b=>a.offsetLeft+a.offsetWidth<=b.offsetLeft||b.offsetLeft+b.offsetWidth<=a.offsetLeft||a.offsetTop+a.offsetHeight<=b.offsetTop||b.offsetTop+b.offsetHeight<=a.offsetTop));})()`),'widgets fit the narrow window without overlaps');
 assert.equal(await js(`localStorage.getItem('capri.desktop.v1')`),savedBeforeNarrow,'automatic packing preserves preferred positions');
 fs.writeFileSync(path.resolve('settings-compact-layout.png'),(await win.webContents.capturePage()).toPNG());
 win.setSize(980,760);await wait(200);
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]).sort((a,b)=>a[0].localeCompare(b[0]))`),beforeNarrow,'widening restores the previous layout and sizes');
 const normalPositions=await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop]).sort((a,b)=>a[0].localeCompare(b[0]))`);
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);
 assert.ok(await js(`(()=>{const pane=document.getElementById('pane-desktop');return Array.from(document.querySelectorAll('#widgets-grid>.w-card')).every(e=>e.offsetLeft+e.offsetWidth<=pane.clientWidth);})()`),'fullscreen layout remains within the viewport');
 await js(`document.querySelector('[data-wid="w-timer"]').scrollIntoView({block:'center',inline:'center'})`);await wait(100);
 const fullDrag=await js(`(()=>{const r=document.querySelector('[data-wid="w-timer"] .w-head').getBoundingClientRect();return {x:Math.round(r.x+25),y:Math.round(r.y+8)};})()`);
 win.show();win.focus();await wait(100);
 win.webContents.sendInputEvent({type:'mouseMove',x:fullDrag.x,y:fullDrag.y});win.webContents.sendInputEvent({type:'mouseDown',x:fullDrag.x,y:fullDrag.y,button:'left',clickCount:1});
 await wait(60);win.webContents.sendInputEvent({type:'mouseMove',x:fullDrag.x+90,y:fullDrag.y+10});await wait(160);
 const rightEdge=await js(`Math.round(document.getElementById('pane-desktop').getBoundingClientRect().right-10)`);
 const initialHorizontalScroll=await js(`document.getElementById('pane-desktop').scrollLeft`);
 win.webContents.sendInputEvent({type:'mouseMove',x:rightEdge,y:fullDrag.y+10});await wait(500);
 assert.equal(await js(`document.getElementById('pane-desktop').scrollLeft`),initialHorizontalScroll,'dragging cannot push widgets beyond the visible board');
 win.webContents.sendInputEvent({type:'mouseUp',x:rightEdge,y:fullDrag.y+10,button:'left',clickCount:1});await wait(100);
 const expandedPositions=await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop]).sort((a,b)=>a[0].localeCompare(b[0]))`);
 assert.notDeepEqual(expandedPositions,normalPositions,'expanded layout accepts independent widget positions');
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop]).sort((a,b)=>a[0].localeCompare(b[0]))`),normalPositions,'normal layout restores after F11');
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop]).sort((a,b)=>a[0].localeCompare(b[0]))`),expandedPositions,'expanded layout restores after F11');
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);

 assert.equal(await js(`document.querySelectorAll('#tabs button[data-page="timers"]').length`),0);

 // Imported tasks use the same in-board expansion, drag preview and persistent data as notes.
 const taskRoot=`document.querySelector('[data-tasks-widget]').shadowRoot`;
 assert.ok(await js(`(()=>{const root=${taskRoot},left=root.querySelector('.widget-head-left').getBoundingClientRect(),right=root.querySelector('.widget-head-right').getBoundingClientRect();return left.right<=right.left;})()`),'task header controls fit at the widget minimum width');
 assert.ok(await js(`${taskRoot}.getElementById('compactTasksList').textContent.includes('Перетащить виджеты под себя')`),'legacy tasks survive the replacement');
 await js(`${taskRoot}.getElementById('quickAddToggleBtn').click();${taskRoot}.getElementById('quickAddInput').value='Проверка задач';${taskRoot}.getElementById('quickAddForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))`);
 assert.ok(await js(`JSON.parse(localStorage.getItem('capri.desktop.v1')).tasks.some(t=>t.title==='Проверка задач')`));
 const tasksLayout=await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])`);
 await js(`${taskRoot}.getElementById('toggleExpandBtn').click()`);await wait(550);
 assert.ok(await js(`document.querySelector('[data-tasks-widget]').closest('.w-card').offsetWidth>700`));
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);
 assert.ok(await js(`document.querySelector('[data-tasks-widget]').closest('.w-card').offsetWidth>700&&${taskRoot}.getElementById('tasksWidget').classList.contains('is-expanded')`),'expanded task editor survives F11');
 await js(`new Promise(resolve=>{document.addEventListener('capri:workspace-transition-end',resolve,{once:true});document.dispatchEvent(new KeyboardEvent('keydown',{key:'F11',bubbles:true,cancelable:true}));})`);
 assert.ok(await js(`document.querySelector('[data-tasks-widget]').closest('.w-card').offsetWidth>700`),'expanded editor remains readable after restoring the window');
 await js(`${taskRoot}.getElementById('detailTitleInput').value='Задача с деталями';${taskRoot}.getElementById('detailTitleInput').dispatchEvent(new Event('input'));${taskRoot}.getElementById('detailNoteInput').value='Комментарий сохранён';${taskRoot}.getElementById('detailNoteInput').dispatchEvent(new Event('input'));${taskRoot}.getElementById('customTagInput').value='МОЙ ТЕГ';${taskRoot}.getElementById('customTagForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));${taskRoot}.getElementById('detailPriorityBtn').click()`);
 const savedTask=await js(`JSON.parse(localStorage.getItem('capri.desktop.v1')).tasks.find(t=>t.title==='Задача с деталями')`);
 assert.equal(savedTask.note,'Комментарий сохранён');assert.equal(savedTask.tag,'МОЙ ТЕГ');assert.equal(savedTask.priority,true);
 await js(`${taskRoot}.getElementById('expandedTasksList').querySelector('[data-task-id="${savedTask.id}"] .task-check').click();${taskRoot}.querySelector('[data-filter="done"]').click()`);
 assert.ok(await js(`${taskRoot}.getElementById('expandedTasksList').textContent.includes('Задача с деталями')`));
 await js(`document.querySelector('[data-tasks-widget]').closest('.w-card').scrollIntoView({block:'start',inline:'nearest'})`);await wait(250);
 fs.writeFileSync(path.resolve('tasks-editor-preview.png'),(await win.webContents.capturePage()).toPNG());
 await js(`${taskRoot}.getElementById('toggleExpandBtn').click()`);await wait(550);
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#widgets-grid>.w-card')).map(e=>[e.dataset.wid,e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])`),tasksLayout);
 await js(`document.querySelector('[data-tasks-widget]').closest('.w-card').scrollIntoView({block:'center',inline:'nearest'})`);await wait(100);win.show();win.focus();await wait(100);
 const taskDrag=await js(`(()=>{const r=${taskRoot}.querySelector('.drag-dots').getBoundingClientRect();return {x:Math.round(r.x+3),y:Math.round(r.y+3)};})()`);
 win.webContents.sendInputEvent({type:'mouseMove',x:taskDrag.x,y:taskDrag.y});win.webContents.sendInputEvent({type:'mouseDown',x:taskDrag.x,y:taskDrag.y,button:'left',clickCount:1});await wait(60);
 win.webContents.sendInputEvent({type:'mouseMove',x:taskDrag.x+45,y:taskDrag.y+20});await wait(200);
 assert.ok(await js(`document.querySelector('.widget-drag-ghost [data-tasks-widget]')?.shadowRoot?.getElementById('compactTasksList').textContent.includes('Задача с деталями')`));
 assert.equal(await js(`getComputedStyle(document.querySelector('.widget-drag-source')).borderTopStyle`),'dashed');
 win.webContents.sendInputEvent({type:'mouseUp',x:taskDrag.x+45,y:taskDrag.y+20,button:'left',clickCount:1});await wait(100);
 await js(`${taskRoot}.getElementById('compactTasksList').querySelector('.task-row').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-5,clientY:innerHeight-5}))`);await wait(180);
 assert.ok(await js(`(()=>{const m=${taskRoot}.getElementById('contextMenu'),r=m.getBoundingClientRect();return m.matches(':popover-open')&&r.right<=innerWidth&&r.bottom<=innerHeight;})()`));
 await js(`${taskRoot}.getElementById('ctxPriorityBtn').click()`);
 await js(`Array.from(${taskRoot}.getElementById('compactTasksList').querySelectorAll('.task-del-btn')).forEach(b=>b.click())`);await wait(300);
 assert.equal(await js(`JSON.parse(localStorage.getItem('capri.desktop.v1')).tasks.length`),0,'concurrent animated deletes remove only the requested tasks');
 assert.equal(await js(`${taskRoot}.getElementById('detailTitleInput').disabled`),true);
 await js(`${taskRoot}.getElementById('toastUndoBtn').click()`);
 assert.equal(await js(`JSON.parse(localStorage.getItem('capri.desktop.v1')).tasks.length`),1,'undo restores a deleted task');

 await js(`(()=>{const a=document.createElement('link'),b=document.createElement('link');a.rel=b.rel='stylesheet';a.href='styles/theme-capri-overlays.css';b.href='styles/persona-dialogue.css';a.id='overlay-a';b.id='overlay-b';document.head.append(a,b);const panel=document.createElement('aside');panel.id='reminder-fixture';panel.className='panel';panel.dataset.kind='remind';panel.innerHTML='<div class="panel__frame"><div class="panel__plate">Таймер завершён</div></div>';document.body.append(panel);})()`);await wait(150);
 assert.equal(await js(`getComputedStyle(document.querySelector('#reminder-fixture .panel__plate')).boxShadow`),'none');
 await js(`document.getElementById('reminder-fixture').remove();document.getElementById('overlay-a').remove();document.getElementById('overlay-b').remove()`);
 console.log('pages',await js(`Array.from(document.querySelectorAll('.page')).map(p=>[p.dataset.page,p.hidden,getComputedStyle(p).display])`));console.log('errors',errors);assert.deepEqual(errors,[]);console.log('PASS embedded workspace, settings controls, live count/model, native IPC, F11 restore');win.destroy();app.quit();
}).catch(e=>{console.error(e);app.exit(1)});
