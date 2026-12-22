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
 protocol.handle('capri',r=>{const media=/^\/__inventory-media\/([a-f0-9-]{36})$/i.exec(new URL(r.url).pathname);if(media){const file=require('../src/main/backpack').inventoryVideo(media[1]);return require('../src/main/inventory-media')(file,r);}const target=path.join(path.resolve(__dirname,'..'),decodeURIComponent(new URL(r.url).pathname));if(!fs.existsSync(target))console.log('missing fixture resource',r.url);return net.fetch(pathToFileURL(target).href);});
 ipcMain.removeHandler('browser:action');ipcMain.removeHandler('mf:state');ipcMain.removeHandler('mf:act');
 const mf=require('../src/main/mainframe');mf.register({state:()=>structuredClone(state),act:async(name,arg)=>{if(name==='set')state.more[arg.key]=arg.value;return null;}});
 const reactions=[];const backpack=require('../src/main/backpack');backpack.register({react:kind=>reactions.push(kind)});require('../src/main/widget-windows').register();mf.open();
 const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('mainframe')) || BrowserWindow.getAllWindows()[0];
 win.webContents.on('console-message',event=>{if(event.level==='error'||event.level===3)errors.push(event.message);});
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),js=async code=>{try{return await win.webContents.executeJavaScript(code);}catch(e){console.error('expression failed:',code);throw e;}};
 await wait(1800);
 await js(`document.querySelector('#main-tabs button[data-page="vault"]').click()`);await wait(300);
 assert.equal(await js(`document.querySelector('#main-tabs button[data-page="vault"]').getAttribute('aria-selected')`),'true');
 await js(`chip.add({text:'Проверка встроенного хранилища',tabId:'main'})`);await wait(600);
 assert.equal(await js(`document.querySelector('.page[data-page="vault"]').hidden`),false);

 assert.equal(await js(`document.querySelectorAll('[data-chip-id]').length`),1);
 const fixture=path.join(temp,'image.png');fs.writeFileSync(fixture,require('electron').nativeImage.createFromBitmap(Buffer.alloc(32*32*4,220),{width:32,height:32}).toPNG());
 await js('chip.add({files:'+JSON.stringify([fixture])+',tabId:"main"})');await wait(600);
 assert.ok(await js(`document.querySelector('[data-preview] img')?.naturalWidth>0`));
 const memory = await js(`(async()=>{
   const {items}=await chip.state();
   const format=bytes=>bytes<1024?bytes+' Б':(bytes/1024).toLocaleString('ru',{maximumFractionDigits:1})+' КБ';
   const media=items.filter(item=>item.kind==='media').reduce((sum,item)=>sum+item.bytes,0);
   const other=items.filter(item=>item.kind!=='media').reduce((sum,item)=>sum+item.bytes,0);
   return {actual:['media','apps','other'].map(id=>document.getElementById('storage-'+id+'-size').textContent), expected:[format(media),'0 Б',format(other)], widths:['media','apps','other'].map(id=>parseFloat(document.getElementById('seg-'+id).style.width))};
 })()`);
 assert.deepEqual(memory.actual,memory.expected);
 assert.equal(memory.widths[1],0);
 assert.ok(Math.abs(memory.widths.reduce((sum,width)=>sum+width,0)-100)<0.01);

 if(process.argv.includes('--compact')) {
   await js(`(async()=>{const {tab}=await chip.action('createTab',{name:'Test'});
     await chip.add({text:'Test file',tabId:tab.id});})()`);
   await wait(600);
   assert.equal(await js(`document.getElementById('add-shortcut').offsetHeight`),32);
   const sizes=await js(`['#create-folder','#import-file','.widget-body .w-tile .icon-box','#items-layer > [data-chip-id] .icon-box'].map(s=>{
     const el=document.querySelector(s);return [el.offsetWidth,el.offsetHeight];
   })`);
   console.log('Vault sizes',sizes);
   assert.deepEqual(sizes.slice(0,2).map(s=>s[1]),[32,32]);
   assert.deepEqual(sizes[2],sizes[3]);
   const grip=await js(`(()=>{
     const el=document.querySelector('.inventory-folder .vw-grip');
     el.scrollIntoView({block:'center'});
     const r=el.getBoundingClientRect();
     return {x:Math.round(r.right-9),y:Math.round(r.bottom-9)};
   })()`);
   const rows=()=>js("Number(document.querySelector('.inventory-folder').dataset.rows)");
   const oldRows=await rows();
   win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...grip});
   await wait(60);
   const oldWidth=await js("document.querySelector('.inventory-folder').offsetWidth");
   win.webContents.sendInputEvent({type:'mouseMove',modifiers:['leftButton'],x:grip.x+135,y:grip.y+120});
   await wait(80);
   win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:grip.x+135,y:grip.y+120});
   await wait(100);
   assert.ok(await rows()>oldRows,'Dragging the folder corner should increase its height');
   assert.ok(await js("document.querySelector('.inventory-folder').offsetWidth")>oldWidth,'Corner drag should increase width');
   await js(`window.testTile=document.querySelector('.widget-body .w-tile');
     document.querySelector('#main-tabs button[data-page="main"]').click()`);
   await wait(450);
   assert.equal(await js(`document.getElementById('pane-desktop').hidden`),false);
   await js(`document.querySelector('#main-tabs button[data-page="vault"]').click()`);
   await wait(450);
   assert.equal(await js(`window.testTile===document.querySelector('.widget-body .w-tile')`),true);
   const p=await js(`(()=>{const r=document.querySelector('#items-layer > [data-chip-id] .desk-item').getBoundingClientRect();
     return {x:Math.round(r.left+30),y:Math.round(r.top+30)};})()`);
   win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...p});
   await wait(60);
   p.x+=23;p.y+=10;
   win.webContents.sendInputEvent({type:'mouseMove',modifiers:['leftButtonDown'],...p});
   await wait(150);
   const delta=await js(`(()=>{const r=document.querySelector('.inventory-drag-label').getBoundingClientRect();
      return [r.left-${p.x},r.top-${p.y}];})()`);
   win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...p});
   console.log('Label offset',delta);
   assert.ok(delta.every(n=>Math.abs(n-8)<2));
   assert.deepEqual(errors,[]);
   win.destroy();app.quit();return;
 }


 assert.equal(await js(`document.querySelector('#pane-vault .top-bar,#pane-vault .explorer-toolbar,#pane-vault .inventory-navigation,#pane-vault #vault-selection')`),null,'legacy controls are removed from the inventory DOM');
 assert.equal(await js(`document.getElementById('inventory-actions')`),null,'extra top-right menu button is removed');
 const navButtons=await js(`['inventory-back','inventory-root'].map(id=>{const style=getComputedStyle(document.getElementById(id));return {id,width:style.width,height:style.height,clipPath:style.clipPath};})`);
 assert.equal(navButtons.every(button=>button.width===button.height&&button.clipPath==='none'&&parseInt(button.width,10)>=36),true,`navigation buttons are full-size squares: ${JSON.stringify(navButtons)}`);
 await js(`document.getElementById('vault-grid').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:240,clientY:180}))`);
 assert.equal(await js(`document.getElementById('file-menu').matches(':popover-open')`),true);
 assert.ok(await js(`document.getElementById('file-menu').textContent.includes('Создать папку')`));
 assert.ok(await js(`[...document.querySelectorAll('#file-menu button')].some(b=>b.textContent.includes('Переместить на диск')&&b.disabled)`));
 assert.equal(await js(`[...document.querySelectorAll('#file-menu button')].some(b=>/закреплен|закрепить|В инвентарь|Назад/i.test(b.textContent))`),false);
 await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);await wait(350);
 assert.equal(await js(`document.getElementById('file-menu').matches(':popover-open')`),false);
 await js(`document.querySelector('.bar-brand').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:240,clientY:180}))`);
 assert.ok(await js(`document.querySelector('#file-menu').textContent.includes('Закрепить окно') || document.querySelector('#file-menu').textContent.includes('Снять закрепление окна')`),'frame menu contains window pin');
 await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 console.log('checking writes');const inventoryFolder=await js(`chip.action('createTab',{name:'Inventory destination'})`);
 console.log('folder created');assert.equal((await js(`chip.action('createTab',{name:'Forbidden',parentId:${JSON.stringify(inventoryFolder.tab.id)}})`)).ok,false);
 // Deliver the renderer's drop at the OS handoff without dragging over the user's desktop.
 let pendingDrop,expectedDragCount=1;
 win.webContents.startDrag = request => {
   assert.equal(request.files.length,expectedDragCount);
   pendingDrop = js(windowDrop);
 };
 let windowDrop;
 const drag = async (target, copy = false) => {
   const before=await js('chip.state().then(data=>JSON.stringify(data.items))');
   windowDrop = `document.querySelector(${JSON.stringify(target)}).dispatchEvent(new DragEvent('drop',{
     bubbles:true,cancelable:true,ctrlKey:${copy},dataTransfer:new DataTransfer()
   }))`;
   await js(`document.querySelector('#items-layer > [data-chip-id] .file-visual').dispatchEvent(new DragEvent('dragstart',{
     bubbles:true,cancelable:true,ctrlKey:${copy},dataTransfer:new DataTransfer()
   }))`);
   await wait(250);
   await pendingDrop;
   for(let attempt=0;attempt<20;attempt++){
     if(await js('chip.state().then(data=>JSON.stringify(data.items))')!==before)break;
     await wait(100);
   }
 };
 const folderRow = '.inventory-folder .vw-head';
 assert.equal(await js(`document.querySelector('.file-export,.file-grip')`),null);
 const original = await js(`document.querySelector('[data-chip-id]').dataset.chipId`);
 await drag(folderRow,true);
 let items = await js(`chip.state().then(data=>data.items)`);
 const duplicate = items.find(item=>item.tabId===inventoryFolder.tab.id);
 assert.ok(duplicate && duplicate.id!==original);
 assert.ok(items.some(item=>item.id===original && item.tabId==='main'));
 await drag(folderRow);
 items = await js(`chip.state().then(data=>data.items)`);
 assert.equal(items.find(item=>item.id===original).tabId,inventoryFolder.tab.id);
 assert.equal(await js(`document.querySelector('#vault-sidebar,.vault-sidebar')`),null);
 assert.equal(await js(`document.querySelectorAll('.vw-files [data-chip-id]').length`),2);
 assert.ok(await js(`(()=>{const w=document.querySelector('.vault-window');w.querySelector('[data-view]').click();w.querySelector('[data-fold]').click();return w.querySelector('.as-list').hidden})()`));
 await js(`document.querySelector('[data-fold]').click();document.querySelector('.vw-head').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
 assert.equal(await js(`document.querySelectorAll('#vault-grid [data-chip-id]').length`),2);
 assert.ok(await js(`document.getElementById('vault-grid').getAnimations().length>0`),'folder navigation animates');
 windowDrop = `(()=>{const grid=document.getElementById('vault-grid'),rect=grid.getBoundingClientRect();grid.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,clientX:rect.left+20,clientY:rect.top+280,dataTransfer:new DataTransfer()}))})()`;
 expectedDragCount=2;
 await js(`document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyA',ctrlKey:true,bubbles:true,cancelable:true}))`);
 assert.equal(await js(`document.querySelectorAll('#items-layer > .is-selected').length`),2);
 const arrangedId=await js(`document.querySelector('[data-chip-id]').dataset.chipId`);
 await js(`document.querySelector('[data-chip-id="${arrangedId}"] .desk-item').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}))`);
 await pendingDrop;
 await wait(600);
 const arrangedSlot=await js(`document.querySelector('[data-chip-id="${arrangedId}"]').dataset.slot`);
 expectedDragCount=1;
 assert.ok(await js(`[...document.querySelectorAll('#items-layer > [data-chip-id]')].every(el=>Number(el.dataset.slot)>1)`),'all selected files move together');
 assert.ok(Number(arrangedSlot)>1,'file can be arranged within the folder');
 await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',altKey:true,bubbles:true,cancelable:true}))`);
 assert.equal(await js(`document.querySelectorAll('#items-layer > [data-chip-id]').length`),1);
 assert.ok(await js(`document.querySelector('.vw-files').classList.contains('as-list')`));
 await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 // Place the folder in an empty slot and leave the board; the slot must survive navigation.
 assert.equal(await js(`(()=>{
   const grid=document.getElementById('vault-grid'), card=grid.querySelector('.inventory-folder .vw-head');
   const rect=grid.getBoundingClientRect(), start=card.getBoundingClientRect();
   const event={bubbles:true,cancelable:true,pointerId:1,clientX:start.left+20,clientY:start.top+12};
   card.setPointerCapture=()=>{};
   card.dispatchEvent(new PointerEvent('pointerdown',event));
   card.dispatchEvent(new PointerEvent('pointermove',{...event,clientX:rect.left+20,clientY:rect.top+140}));
   const wrap=card.closest('.inventory-folder');
   if(!grid.classList.contains('is-inventory-dragging')||wrap.style.gridRowStart!=='2'||wrap.style.gridColumnStart!=='1')return false;
   card.dispatchEvent(new PointerEvent('pointerup',event));
   const slot=card.closest('.inventory-folder').dataset.slot;
   card.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',altKey:true,bubbles:true,cancelable:true}));
   return Number(slot)>1 && grid.querySelector('.inventory-folder').dataset.slot===slot;
 })()`),true,'grid highlights empty cells and keeps saved slots');
 assert.ok(await js(`document.getElementById('inventory-count').textContent.includes('файл')`));
 // Rubber-band selection covers the two root icons, including the folder on row two.
 win.show();win.focus();await wait(300);
 // The offline fixture has no desktop controller to unfold the mainframe.
 await js(`document.getElementById('capri-shell').classList.remove('cp-pre')`);
 assert.equal(await js(`getComputedStyle(document.querySelector('.vault-window')).borderRadius`),'0px');
 console.log('checking panels');
 await js(`(()=>{const q=document.querySelector('#inventory-search');q.value='image';q.dispatchEvent(new Event('input'))})()`);
 assert.equal(await js(`document.querySelectorAll('#items-layer [data-chip-id]').length`),2);
 await js(`(()=>{const q=document.querySelector('#inventory-search');q.value='';q.dispatchEvent(new Event('input'))})()`);
 await js(`document.querySelector('#widget-nav .side-item').click()`);
 assert.equal(await js(`document.querySelectorAll('#items-layer > [data-chip-id]').length`),0);
 assert.equal(await js(`document.querySelectorAll('.vw-files [data-chip-id]').length`),2);
 await js(`document.querySelector('#widget-nav .side-item').click()`);
 assert.equal(await js(`document.querySelector('.vault-tools,#type-nav,[data-list],[data-size],[data-open],.win-statusbar')`),null);
 assert.equal(await js(`document.querySelectorAll('#widget-nav .side-item').length`),1);
 await js(`document.querySelector('.widget-header .folder-color').click()`);
 await js(`(()=>{const color=document.querySelector('.vault-palette input');color.value='#34cc99';color.dispatchEvent(new Event('input'));document.querySelector('.vault-palette footer button').click()})()`);
 assert.equal(await js(`document.querySelector('#widget-nav .folder-color').value`),'#34cc99');
 await wait(300);
 assert.ok(await js(`(()=>{
   const w=document.querySelector('.inventory-folder'), cells=document.querySelectorAll('.grid-cell:not(.inventory-cell)');
   const a=cells[+w.dataset.slot].getBoundingClientRect(),b=cells[+w.dataset.slot+2].getBoundingClientRect();
   const r=w.firstElementChild.getBoundingClientRect();
   return Math.abs(a.left-r.left)<1 && Math.abs(b.right-r.right)<1 && Math.abs(a.top-r.top)<1;
 })()`),'window aligns to three grid cells');
 const boxRect = await js(`(()=>{const r=document.getElementById('vault-grid').getBoundingClientRect();return {x:Math.round(r.left),y:Math.round(r.top)};})()`);
 for(const event of [
   {type:'mouseMove',x:boxRect.x+20,y:boxRect.y+3},
   {type:'mouseDown',x:boxRect.x+20,y:boxRect.y+20,button:'left',clickCount:1},
   {type:'mouseMove',x:boxRect.x+550,y:boxRect.y+260},
   {type:'mouseUp',x:boxRect.x+550,y:boxRect.y+260,button:'left',clickCount:1}
 ]) {win.webContents.sendInputEvent(event);await wait(40);}
 assert.equal(await js(`document.querySelectorAll('#items-layer .is-selected').length`),2,'rubber band selects files and folders');
 await js(`document.querySelector('.vw-head').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));document.getElementById('inventory-root').click()`);
 assert.equal(await js(`document.getElementById('inventory-root').disabled`),true);
 const external = path.join(temp,'external-drop.txt');
 fs.writeFileSync(external,'external payload');
 await wait(300);
 const rect = await js(`(()=>{const r=document.querySelector('.inventory-folder .vw-head').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 assert.ok(await js(`Boolean(document.elementFromPoint(${rect.x},${rect.y})?.closest('.inventory-folder'))`),'folder receives pointer events');
 win.webContents.debugger.attach('1.3');
 try {
   const data={items:[],files:[external],dragOperationsMask:17};
   for (const type of ['dragEnter','dragOver','drop']) await win.webContents.debugger.sendCommand('Input.dispatchDragEvent',{type,...rect,data});
 } finally { win.webContents.debugger.detach(); }
 await wait(350);
 const imported=await js(`chip.state().then(data=>data.items.find(item=>item.name==='external-drop.txt'))`);
 assert.equal(imported?.tabId,inventoryFolder.tab.id,'external Windows path dropped on virtual folder');
 assert.equal(fs.existsSync(external),false);

 // Filesystem watching is active while the workspace is visible.
 win.show();win.focus();
 await js('chip.state().then(()=>true)');
 const directFolder=path.join(temp,'vault','Existing from Explorer');
 fs.mkdirSync(directFolder);
 fs.writeFileSync(path.join(directFolder,'known.txt'),'known');
 await wait(1500);
 assert.ok(await js(`Array.from(document.querySelectorAll('.inventory-folder')).some(card=>card.textContent.includes('Existing from Explorer'))`),'root watcher discovers external folders');
 const existingFolder=await js(`chip.add({files:[${JSON.stringify(directFolder)}],move:true,foldersAsTabs:true,tabId:'main'})`);
 assert.equal(existingFolder.ok,true,'adding an existing root folder succeeds');
 assert.equal(existingFolder.tabs.length,1);
 const managedFile=await js(`chip.state().then(data=>data.items.find(item=>item.name==='known.txt'))`);
 const fromInventory=await js(`chip.add({files:[${JSON.stringify(path.join(directFolder,'known.txt'))}],tabId:'main',move:true})`);
 assert.equal(fromInventory.ok,true);
 assert.equal(fromInventory.items[0].id,managedFile.id,'moving a managed file preserves its identity');
 assert.ok(fs.existsSync(path.join(temp,'vault','known.txt')));
 const video=path.join(temp,'sample.webm');
 const bytes=await js(`new Promise(resolve=>{
   const Canvas=document.createElement('canvas');Canvas.width=48;Canvas.height=48;
   const ctx=Canvas.getContext('2d');const stream=Canvas.captureStream(10);
   const record=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),parts=[];
   record.ondataavailable=event=>parts.push(event.data);
   record.onstop=async()=>{stream.getTracks().forEach(track=>track.stop());resolve([...new Uint8Array(await new Blob(parts).arrayBuffer())]);};
   record.start();ctx.fillRect(0,0,20,20);setTimeout(()=>{ctx.fillRect(20,20,20,20);},130);setTimeout(()=>record.stop(),350);
 })`);
 fs.writeFileSync(video,Buffer.from(bytes));
 const videoResult=await js(`chip.add({files:[${JSON.stringify(video)}],tabId:'main'})`);
 const streamed=await js(`fetch('capri://app/__inventory-media/${videoResult.items[0].id}',{headers:{Range:'bytes=10-19'}}).then(async response=>({status:response.status,range:response.headers.get('Content-Range'),length:(await response.arrayBuffer()).byteLength}))`);
 assert.deepEqual(streamed,{status:206,range:`bytes 10-19/${bytes.length}`,length:10},'video preview serves seekable byte ranges');
 await wait(150);
 await js(`document.querySelector('[data-chip-id="${videoResult.items[0].id}"] .desk-item').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));document.querySelector('#file-menu button').click()`);
 await wait(500);
 assert.ok(await js(`document.querySelector('.inventory-video')?.videoWidth===48`),'real WebM reaches the media player');
 assert.ok(await js(`!document.querySelector('#file-preview .native-range')`),'no duplicate value under seek bar');
 win.show();win.focus();
 await win.webContents.executeJavaScript(`document.getElementById('media-mute').click();document.getElementById('media-expand').click()`,true);
 await wait(550);
 assert.ok(await js(`document.querySelector('.inventory-video').muted && document.fullscreenElement===document.querySelector('.media-dialog')`),'fullscreen video');
 assert.ok(await js(`Math.abs(document.fullscreenElement.clientWidth-screen.width)<=2 && Math.abs(document.fullscreenElement.clientHeight-screen.height)<=2`),'player covers the display');
 await js(`document.getElementById('media-expand').click()`);await wait(450);
 assert.ok(await js(`!document.fullscreenElement`));
 if(process.env.CAPRI_INVENTORY_REVIEW){
   win.show();await js(`document.querySelector('#capri-shell').classList.remove('cp-pre')`);await wait(300);
   await fs.promises.writeFile(process.env.CAPRI_INVENTORY_REVIEW+'.video.png',(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 }
 assert.ok(await js(`document.getElementById('media-seek').type==='range'`),'video timeline supports dragging and keyboard seeking');
 await js(`document.getElementById('preview-close').click()`);

 const {clipboard}=require('electron');
 await clipboard.writeText('привет ,мир!');
 await js(`document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyV',key:'v',ctrlKey:true,bubbles:true,cancelable:true}))`);
 await wait(450);
 const pasted = await js(`chip.state().then(data=>data.items.find(item=>item.text==='привет ,мир!'))`);
 assert.ok(pasted,'Ctrl+V imports clipboard text');
 await js(`document.querySelector('[data-chip-id="${pasted.id}"] .desk-item').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));document.querySelector('#file-menu button').click()`);
 await wait(100);
 assert.equal(await js(`document.querySelector('.inventory-text')?.value`),'привет ,мир!');
 await js(`document.getElementById('preview-fix').click();document.getElementById('preview-save').click()`);
 await wait(220);
 assert.equal(await js(`chip.action('readText',{id:"${pasted.id}"}).then(reply=>reply.text)`),'Привет, мир!');
 await js(`document.getElementById('preview-close').click();document.querySelector('[data-chip-id="${pasted.id}"] .desk-item').click();document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyC',key:'c',ctrlKey:true,bubbles:true,cancelable:true}))`);
 await wait(180);
 assert.equal(await clipboard.readText(),'Привет, мир!');
 await js(`document.querySelector('[data-chip-id="${pasted.id}"] .desk-item').click();document.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true,cancelable:true}))`);
 await wait(120);
 assert.ok(await js(`document.getElementById('file-preview').open && !document.querySelector('#win-inspector') && document.querySelector('#preview-format').textContent && document.querySelector('#preview-folder').textContent`),'Space opens preview with properties');
 await js(`document.querySelector('#preview-close').dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true,cancelable:true}))`);
 assert.equal(await js(`document.getElementById('file-preview').open`),false);
 if(process.env.CAPRI_INVENTORY_REVIEW) {
   win.show();win.focus();
   await js(`document.getElementById('vault-grid').click()`);await wait(1800);
   await js(`document.querySelector('#capri-shell').classList.remove('cp-pre','window-departing');document.querySelectorAll('#capri-shell').forEach(el=>el.getAnimations().forEach(animation=>animation.cancel()))`);
   await wait(300);
   await js(`document.querySelector('.vw-head [data-view]').click()`);
   await wait(300);
   const screenshot=await win.webContents.capturePage();
   fs.writeFileSync(process.env.CAPRI_INVENTORY_REVIEW,screenshot.toPNG());
   await js(`document.querySelector('.widget-header .folder-color').click()`);await wait(300);
   fs.writeFileSync(process.env.CAPRI_INVENTORY_REVIEW+'.palette.png',(await win.webContents.capturePage()).toPNG());
 }
 await js(`document.querySelector('#create-folder').click()`);
 await wait(450);
 assert.ok(await js(`[...document.querySelectorAll('.widget-title')].some(e=>e.textContent==='Виджет 1')`));
 await js(`(()=>{const title=[...document.querySelectorAll('.widget-title')].find(e=>e.textContent==='Виджет 1');
 title.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
 const input=document.querySelector('.widget-title-input');input.value='Renamed';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`);
 await wait(450);
 assert.ok(await js(`chip.state().then(data=>data.tabs.some(t=>t.name==='Renamed'))`));
 const picked=path.join(temp,'picked-by-button.txt');
 fs.writeFileSync(picked,'file picker');
 const dialog=require('electron').dialog, originalPicker=dialog.showOpenDialog;
 const targetId=await js(`chip.state().then(data=>data.tabs.find(t=>t.name==='Renamed').id)`);
 try {
   dialog.showOpenDialog=async(_owner,options)=>{
     assert.deepEqual(options.properties,['openFile','multiSelections']);
     return {canceled:false,filePaths:[picked]};
   };
   await js(`document.querySelector('[data-color-folder="${targetId}"].side-item').click();document.querySelector('#import-file').click()`);
   for(let i=0;i<30&&fs.existsSync(picked);i++)await wait(100);
   assert.equal(fs.existsSync(picked),false);
   // The move can finish before the inventory metadata is committed.
   let importedTab;
   for(let i=0;i<30 && importedTab===undefined;i++){
     importedTab=await js(`chip.state().then(data=>data.items.find(item=>item.name==='picked-by-button.txt')?.tabId)`);
     if(importedTab===undefined)await wait(100);
   }
   assert.equal(importedTab,targetId);
 } finally {dialog.showOpenDialog=originalPicker;}
 await js(`chip.action('desktopFolder',{id:"${targetId}",x:100,y:100,width:400,height:300})`);
 await wait(1200);
 const folderWin=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('widget=folder-'));
 assert.ok(folderWin,'desktop folder created');
 const widgetJS=code=>folderWin.webContents.executeJavaScript(code);
 assert.ok(await widgetJS(`document.querySelector('.vw-files .desk-item')?.getBoundingClientRect().width>0`),'desktop folder file visible');
 await widgetJS(`document.querySelector('.vw-head').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))`);
 assert.ok(await widgetJS(`/закрепить окно|снять закрепление окна/i.test(document.querySelector('#file-menu').textContent)`),'desktop folder frame menu contains window pin');
 await widgetJS(`document.querySelector('#vault-grid').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))`);
 assert.equal(await widgetJS(`/закрепить окно|снять закрепление окна/i.test(document.querySelector('#file-menu').textContent)`),false,'folder content menu does not contain window pin');
 await widgetJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 assert.ok(await widgetJS(`document.querySelector('.vw-files .desk-item').click();
   !!document.querySelector('.vw-files .is-selected') && !document.getElementById('file-preview').open`),'click selects nested file');
 const shell=require('electron').shell, originalOpen=shell.openPath;
 let openedPath;
 try {
   shell.openPath=async file=>{openedPath=file;return '';};
   await widgetJS(`document.querySelector('.vw-files .desk-item').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
   await wait(250);
   assert.equal(path.basename(openedPath),'picked-by-button.txt');
 } finally {shell.openPath=originalOpen;}
 let exported;
 win.webContents.startDrag=request=>{exported=request.files[0];};
 await js(`chip.drag({folderId:"${targetId}"})`);
 await wait(300);
 assert.ok(fs.statSync(exported).isDirectory(),'native drag exports a real directory');
 const colors=await widgetJS(`[...document.querySelectorAll('.palette-presets button')].map(btn=>getComputedStyle(btn).backgroundColor)`);
 assert.equal(new Set(colors).size,10,'desktop palette shows distinct swatches');
 const originalHeight=folderWin.getBounds().height;
 for(const height of [42,originalHeight]){
   await widgetJS(`document.querySelector('[data-fold]').click()`);
   await wait(400);
   assert.equal(folderWin.getBounds().height,height);
 }
 folderWin.destroy();
 const exportDir=path.join(temp,'exported-from-menu');
 fs.mkdirSync(exportDir);
 try {
   dialog.showOpenDialog=async(_owner,options)=>{
     assert.deepEqual(options.properties,['openDirectory']);
     return {canceled:false,filePaths:[exportDir]};
   };
   await js(`document.querySelector('.vw-files .desk-item').click();
     document.getElementById('vault-grid').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:240,clientY:180}));
     [...document.querySelectorAll('#file-menu button')].find(b=>b.textContent.includes('Переместить на диск')).click()`);
   for(let i=0;i<30&&!fs.existsSync(path.join(exportDir,'picked-by-button.txt'));i++)await wait(100);
   assert.equal(fs.readFileSync(path.join(exportDir,'picked-by-button.txt'),'utf8'),'file picker');
   assert.equal(await js(`chip.state().then(data=>data.items.some(item=>item.name==='picked-by-button.txt'))`),false);
 } finally {dialog.showOpenDialog=originalPicker;}
 const beforeLinks=reactions.length;
 const overlayLink=await js(`chip.add({files:[],text:'https://example.com/overlay',move:true})`);
 assert.equal(overlayLink.items[0].kind,'link','empty file list must not discard a dropped link');
 await js(`(async()=>{
   const {acceptVaultDrop,storeDrop}=await import('./js/vault-drop.mjs');
   const data=new DataTransfer();
   Object.defineProperty(data,'effectAllowed',{value:'copyLink'});
   data.setData('text/uri-list','# Browser title\\r\\nhttps://example.com/body');
   data.setData('text/plain','Browser title');
   const event={dataTransfer:data,ctrlKey:false,preventDefault(){}};
   if(!acceptVaultDrop(event))throw Error('link refused');
   await storeDrop({backpackAdd:chip.add,pathForFile:chip.pathForFile},event);
 })()`);
 assert.ok(await js(`chip.state().then(data=>data.items.some(item=>item.text==='https://example.com/body'))`));
 const linkUrl='https://example.com/capri-vault';
 await js(`(()=>{const data=new DataTransfer();data.setData('text/uri-list',${JSON.stringify(linkUrl)});document.getElementById('vault-grid').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));})()`);
 await wait(350);
 const linkState=await js(`chip.state().then(data=>data.items.find(item=>item.text===${JSON.stringify(linkUrl)}))`);
 assert.equal(linkState.kind,'link');assert.match(linkState.name,/\.url$/);
 assert.ok(await js(`(()=>{const el=document.querySelector('[data-chip-id="${linkState.id}"]');return el?.dataset.cols==='2'&&el.querySelector('.item-label').firstChild.textContent===${JSON.stringify(linkUrl)}})()`),'web link occupies two cells');
 exported=null;
 await js(`chip.drag({ids:["${linkState.id}"]})`);
 await wait(300);
 assert.match(exported,/\.url$/i);
 assert.ok(fs.readFileSync(exported,'utf8').includes(linkUrl));
 assert.deepEqual(reactions.slice(beforeLinks),['put','put','put'],'each saved link is acknowledged');
 const originalLinkPath=exported;
 const movedLink=await js(`chip.action('moveToTab',{id:"${linkState.id}",tabId:'main'})`);
 assert.ok(movedLink.ok,movedLink.error);
 assert.equal(fs.existsSync(originalLinkPath),false);
 const reopened=require('../src/main/backpack-store').createBackpackStore(backpack.root);
 const matches=reopened.load().items.filter(item=>item.text===linkUrl);
 assert.equal(matches.length,1);
 assert.equal(matches[0].tabId,'main');
 assert.equal(matches[0].id,linkState.id);
 assert.ok(fs.readFileSync(reopened.file(matches[0]),'utf8').includes(linkUrl));
 const linkExport=reopened.exportTo(linkState.id,exportDir);
 assert.ok(fs.readFileSync(linkExport.path,'utf8').includes(linkUrl));
 assert.equal(reopened.load().items.some(item=>item.id===linkState.id),false);

 assert.ok(await js(`chip.detach('tasks',{x:80,y:80,width:450,height:360})`));
 await wait(1000);
 const tasksWin=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('widget=tasks'));
 const compact=tasksWin.getBounds();
 const {toggleDesktopWidgets}=require('../src/main/widget-windows');
 toggleDesktopWidgets();
 await wait(300);
 assert.equal(tasksWin.isVisible(),false);
 toggleDesktopWidgets();
 await wait(300);
 assert.ok(tasksWin.isVisible());
 assert.deepEqual(tasksWin.getBounds(),compact);
 const toggleTasks=()=>tasksWin.webContents.executeJavaScript(`document.querySelector('[data-tasks-widget]').shadowRoot.getElementById('toggleExpandBtn').click()`);
 await toggleTasks();
 await wait(700);
 assert.ok(tasksWin.getBounds().width>compact.width,'native task expansion');
 await toggleTasks();
 await wait(700);
 assert.deepEqual(tasksWin.getBounds(),compact,'tasks return to grid position');
 tasksWin.destroy();
 console.log('PASS inventory menus, previews, empty-area drag, writes and flat folders',errors);assert.deepEqual(errors,[]);win.destroy();app.quit();
}).catch(e=>{console.error(e);app.exit(1)});
