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
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1120,height:880,show:true,webPreferences:{offscreen:true,backgroundThrottling:false,preload:path.join(__dirname,'../src/mainframe-preload.js'),contextIsolation:true,sandbox:true}});
 win.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});
 await win.loadFile(path.join(__dirname,'../src/renderer/mainframe.html'));
 const js=code=>win.webContents.executeJavaScript(code),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const rect=selector=>js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`);
 const click=async selector=>{await js(`document.querySelector(${JSON.stringify(selector)}).click()`);await wait(300);};
 const drag=async(x,y,toX,toY,during)=>{win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(x),y:Math.round(y)});win.webContents.sendInputEvent({type:'mouseDown',x:Math.round(x),y:Math.round(y),button:'left',clickCount:1});for(let i=1;i<=12;i++){win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(x+(toX-x)*i/12),y:Math.round(y+(toY-y)*i/12),button:'left',modifiers:['leftButtonDown']});await wait(16);if(i===6&&during)await during();}win.webContents.sendInputEvent({type:'mouseUp',x:Math.round(toX),y:Math.round(toY),button:'left',clickCount:1});await wait(300);};
 const go=async page=>{for(let i=0;i<8;i++){if(await js(`Boolean(document.querySelector('#tabs button[data-page="${page}"]'))`)){await click(`#tabs button[data-page="${page}"]`);return;}await click('#tabs .next');}throw Error('Page not found '+page);};
 const shot=async name=>fs.promises.writeFile(path.join(temp,name+'.png'),(await win.webContents.capturePage()).toPNG());
 await wait(850);await go('settings');
 // Persistent 2-column icon sidebar matching design/capri 6 groups + Все настройки.
 const navGroups=await js(`Array.from(document.querySelectorAll('#settings-sections button.settings-nav-btn')).map(b=>({group:b.dataset.group,label:b.querySelector('b')?.textContent,hasSvg:Boolean(b.querySelector('.settings-nav-ico svg'))}))`);
 assert.deepEqual(navGroups.map(g=>g.group),['all','brain','voice','screen','look','ext','sys']);
 assert(navGroups.every(g=>g.hasSvg),'Every settings group button must render an SVG icon');
 assert.equal(await js(`document.querySelector('.settings-content section:not([hidden])').dataset.cat`),'brain');
 assert(await js(`(()=>{const n=document.querySelector('#settings-sections').getBoundingClientRect(),c=document.querySelector('.settings-content').getBoundingClientRect();return c.left>n.right})()`));
 await js(`Array.from(document.querySelectorAll('#settings-sections button')).find(b=>b.textContent.includes('Голос и слух')).click()`);await wait(250);
 assert.equal(await js(`document.querySelector('[data-cat="hear"]').hidden`),false);
 assert.equal(await js(`document.querySelector('[data-cat="voice"]').hidden`),false);
 await shot('settings-sidebar');win.setSize(720,850);await wait(120);assert(await js(`document.documentElement.scrollWidth<=innerWidth`));win.setSize(1120,880);await wait(120);
 // Vertical <-> Horizontal layout toggle + Pip-Boy 2-tier sorting hierarchy in Cyberpunk style.
 await click('#settings-layout-toggle');
 assert.equal(await js(`document.querySelector('.page[data-page="settings"]').dataset.settingsLayout`),'horizontal');
 assert.equal(await js(`getComputedStyle(document.getElementById('settings-sections')).display`),'none');
 assert.equal(await js(`getComputedStyle(document.getElementById('settings-h-primary')).display`),'flex');
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#settings-h-primary button')).map(b=>b.textContent.trim())`),['Система','Капри','Действия','Данные']);
 await click('#settings-h-primary button[data-primary="system"]');
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#settings-h-secondary button')).map(b=>b.textContent.trim())`),['Мозг','LLM','Экран','Клавиши']);
 await click('#settings-h-secondary button[data-sub="llm"]');
 assert.equal(await js(`document.querySelector('[data-llm-controls]').hidden`),false);
 assert.equal(await js(`document.querySelector('[data-cat="brain"]').hidden`),true);
 await click('#settings-h-primary button[data-primary="capri"]');
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#settings-h-secondary button')).map(b=>b.textContent.trim())`),['Облик','Слух','Голос','Поведение','Профиль']);
 await click('#settings-h-secondary button[data-sub="voice"]');
 assert.equal(await js(`document.querySelector('[data-cat="voice"]').hidden`),false);
 assert.equal(await js(`document.querySelector('[data-cat="hear"]').hidden`),true);
 await click('#settings-h-primary button[data-primary="system"]');
 assert.equal(await js(`document.querySelector('#settings-h-secondary button.on').dataset.sub`),'llm');
 assert.equal(await js(`document.querySelector('[data-llm-controls]').hidden`),false);
 await click('#settings-h-primary button[data-primary="actions"]');
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#settings-h-secondary button')).map(b=>b.textContent.trim())`),['Доступ','Скиллы','Плагины']);
 await click('#settings-h-primary button[data-primary="data"]');
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('#settings-h-secondary button')).map(b=>b.textContent.trim())`),['Загрузки','Все настройки']);
 await click('#settings-h-secondary button[data-sub="all"]');
 assert.equal(await js(`document.querySelector('[data-cat="brain"]').hidden`),false);
 assert.equal(await js(`document.querySelector('[data-cat="dl"]').hidden`),false);
 await click('#settings-h-primary button[data-primary="capri"]');
 await click('#settings-h-secondary button[data-sub="look"]');
 await shot('settings-horizontal');
 win.setSize(720,850);win.webContents.invalidate();await wait(260);assert(await js(`document.documentElement.scrollWidth<=innerWidth`),'No horizontal overflow in narrow horizontal settings mode');
 await shot('settings-horizontal-narrow');
 win.setSize(1120,880);win.webContents.invalidate();await wait(200);
 await click('#settings-layout-toggle');
 assert.equal(await js(`document.querySelector('.page[data-page="settings"]').dataset.settingsLayout`),'vertical');
 assert.equal(await js(`document.getElementById('settings-sections').hidden`),false);
 await js(`Array.from(document.querySelectorAll('#settings-sections button')).find(b=>b.textContent.includes('Голос и слух')).click()`);await wait(250);
 // A drag on the native settings range changes and saves the real boost value.
 await js(`document.querySelector('.settings-content input[data-key=micBoost]').scrollIntoView({block:'center'})`);await wait(100);
 const boost=await rect('input[data-key=micBoost]');
 await drag(boost.x+boost.width*.25,boost.y+boost.height/2,boost.x+boost.width*.65,boost.y+boost.height/2);
 assert(state.hearing.boost>100);const beforeHold=state.hearing.boost;const plus=await rect('input[data-key=micBoost] ~ .native-range-step');const ax=Math.round(plus.x+plus.width/2),ay=Math.round(plus.y+plus.height/2);win.webContents.sendInputEvent({type:'mouseDown',x:ax,y:ay,button:'left',clickCount:1});await wait(680);win.webContents.sendInputEvent({type:'mouseUp',x:ax,y:ay,button:'left',clickCount:1});await wait(100);assert(state.hearing.boost>=beforeHold+50);
 // Upper menu supports a held horizontal gesture as well as normal clicks.
 await js(`document.querySelector('main').scrollTop=0`);const contentBefore=await rect('.settings-content'),sectionTitle=await rect('.settings-content section:not([hidden]) h2');await drag(sectionTitle.x+80,sectionTitle.y+12,sectionTitle.x+80,sectionTitle.y-60);assert.deepEqual(await rect('.settings-content'),contentBefore);assert.equal(await js(`getSelection().toString()`),'');
 // Compact single-row topbar with Q/E concave tabs, no top divider, vertical linear gradient, and search modal.
 assert.equal(await js(`Boolean(document.querySelector('.bar-top #tabs'))`),true);
 assert.equal(await js(`getComputedStyle(document.querySelector('.bar-top')).borderBottomWidth`),'0px');
 const frameBg=await js(`getComputedStyle(document.querySelector('.frame')).backgroundImage`);
 assert(frameBg.includes('linear-gradient(rgb')||frameBg.includes('linear-gradient(180deg'),'Expected vertical linear gradient: '+frameBg);
 assert(!frameBg.includes('radial-gradient'),'Expected no radial-gradient on .frame: '+frameBg);
 assert.equal(await js(`document.querySelectorAll('#main-tabs button.tab').length`),6);
 assert.equal(await js(`document.querySelector('#tabs .key.prev').textContent`),'Q');
 assert.equal(await js(`document.querySelector('#tabs .key.next').textContent`),'E');
 assert.equal(await js(`document.querySelector('#tabs').getBoundingClientRect().top<40`),true);
 const arcCheck=await js(`(()=>{const t=p=>document.querySelector('#main-tabs .tab[data-page="'+p+'"]'),n=e=>parseFloat(e.style.getPropertyValue('--arc-y'))||0,r=e=>parseFloat(e.style.getPropertyValue('--arc-rot'))||0;return {leftY:n(t('main')),midY:n(t('settings')),rightY:n(t('role')),leftRot:r(t('main')),rightRot:r(t('role')),chCount:t('settings').querySelectorAll('.tab-ch').length}})()`);
 assert(arcCheck.midY>arcCheck.leftY&&arcCheck.midY>arcCheck.rightY,'Center tabs should dip below edge tabs: '+JSON.stringify(arcCheck));
 assert(arcCheck.leftRot>0&&arcCheck.rightRot<0,'Outer tabs should tilt symmetrically along arc: '+JSON.stringify(arcCheck));
 assert(arcCheck.chCount>0,'Tab characters should wrap in .tab-ch for curved text');
 await click('#main-tabs .tab[data-page="timers"]');
 assert.equal(await js(`document.querySelector('.page:not([hidden])').dataset.page`),'timers');
 win.webContents.sendInputEvent({type:'keyDown',keyCode:'Q'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Q'});await wait(300);
 assert.equal(await js(`document.querySelector('.page:not([hidden])').dataset.page`),'settings');
 await click('#tabs .key.next');
 assert.equal(await js(`document.querySelector('.page:not([hidden])').dataset.page`),'timers');
 await click('#open-search');
 assert.equal(await js(`document.querySelector('#search-modal').hidden`),false);
 assert(await js(`document.querySelectorAll('#search-results button').length>0`));
 await js(`{const inp=document.querySelector('#top-search');inp.value='Микрофон';inp.dispatchEvent(new Event('input'))}`);await wait(80);
 assert(await js(`document.querySelector('#search-results').textContent.toLowerCase().includes('микрофон')`));
 await shot('search-modal');
 win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await wait(120);
 assert.equal(await js(`document.querySelector('#search-modal').hidden`),true);
 await click('#open-search');
 await js(`{const inp=document.querySelector('#top-search');inp.value='Температура';inp.dispatchEvent(new Event('input'))}`);await wait(80);
 await click('#search-results button');
 assert.equal(await js(`document.querySelector('.page:not([hidden])').dataset.page`),'settings');
 win.setSize(980,820);await wait(200);
 assert(await js(`document.documentElement.scrollWidth<=innerWidth`),'No overflow at 980x820');
 await shot('settings-980');
 await go('role');await click('#tabs .key.next');assert.equal(await js(`document.querySelector('.page:not([hidden])').dataset.page`),'main');
 await shot('main-980');
 const footCheck=await js(`(()=>{const f=document.querySelector('.foot'),fs=getComputedStyle(f),btns=[...document.querySelectorAll('.foot button')];return {bg:fs.backgroundImage,borderTop:fs.borderTopWidth,height:f.getBoundingClientRect().height,hudV:getComputedStyle(document.querySelector('.hud-v')).display,ver:document.querySelector('.foot #ver')?.textContent,ids:btns.map(b=>b.id),heights:btns.map(b=>Math.round(b.getBoundingClientRect().height))}})()`);
 assert.equal(footCheck.bg,'none','Footer should not render top curved divider');
 assert.equal(footCheck.borderTop,'0px','Footer should not render top border');
 assert(footCheck.height<=46,'Footer should be compact, got '+footCheck.height);
 assert.equal(footCheck.hudV,'none','.hud-v badge should be hidden');
 assert.equal(footCheck.ver,'v0.9.33');
 assert.deepEqual(footCheck.ids,['foot-toggle-capri','foot-mute','foot-new-chat','quit']);
 assert(footCheck.heights.every(h=>h<=30&&Math.abs(h-footCheck.heights[0])<=1),'Footer buttons should share compact uniform height: '+JSON.stringify(footCheck.heights));
 await click('#foot-toggle-capri');assert.equal(state.capri.visible,false);assert.equal(await js(`document.getElementById('foot-toggle-lbl').textContent`),'Показать Капри');
 await click('#foot-toggle-capri');assert.equal(state.capri.visible,true);
 await click('#foot-mute');assert.equal(state.capri.muted,true);assert.equal(await js(`document.getElementById('foot-mute-lbl').textContent`),'Звук выкл');
 await click('#foot-mute');assert.equal(state.capri.muted,false);
 await click('#foot-new-chat');await wait(250);assert.equal(await js(`document.querySelector('.page:not([hidden])').dataset.page`),'chat');
 await go('main');
 win.setSize(1120,880);await wait(150);
 await go('chat');await click('#browser-open');await click('#file-search-open');assert.equal(browserOpens,1);assert.equal(explorerOpens,1);assert.equal(await js(`document.querySelectorAll('.chat-heading #c-new-top,.chat-heading #c-forget').length`),0);assert.equal(await js(`document.querySelector('.bar-top h1').textContent`),'PROJECT CAPRICORN');assert(await js(`document.querySelector('#c-send path').getAttribute('d').includes('M12 20V4')`));
 assert.equal(await js(`getComputedStyle(document.querySelector('.chat-brand')).display`),'none');assert.equal(await js(`getComputedStyle(document.querySelector('.msg>b')).display`),'block');
 assert(await js(`document.querySelector('#c-form').closest('.chat-conversation')!==null`));
 assert.equal(await js(`document.querySelectorAll('.msg.is-her .msg-actions button').length`),2);
 await click('#c-effort-toggle');
 assert.equal(await js(`document.querySelector('#c-effort-range').closest('.native-range')`),null);
 await js(`window.dragValues=[];document.querySelector('#c-effort-range').addEventListener('input',e=>dragValues.push(e.target.value))`);
 const range=await rect('#c-effort-range');
 await drag(range.x+range.width*.5,range.y+range.height/2,range.x+range.width*.96,range.y+range.height/2);
 assert.equal(state.more.chatEffort,'max');assert(await js(`new Set(dragValues).size>5`));assert.equal(await js(`document.querySelectorAll('.effort-stops button').length`),5);
 assert.equal(await js(`document.querySelector('#c-effort-range').value`),'4');
 assert(await js(`document.querySelector('#c-send svg').getBoundingClientRect().width>=18`));await shot('chat');
 const chatFoot=await js(`(()=>{const f=document.querySelector('.foot'),c=document.querySelector('#c-form');return {display:getComputedStyle(f).display,height:f.getBoundingClientRect().height,top:f.getBoundingClientRect().top,formBottom:c.getBoundingClientRect().bottom}})()`);
 assert.equal(chatFoot.display,'flex','Footer should be visible in chat');
 assert(chatFoot.height>0,'Footer should have non-zero height in chat');
 assert(chatFoot.formBottom<=chatFoot.top,'Chat composer must not overlap footer: '+JSON.stringify(chatFoot));
 // Keyboard and pointer both use the same setting, and composer still sends messages.
 await js(`document.querySelector('#c-effort-range').focus()`);
 win.webContents.sendInputEvent({type:'keyDown',keyCode:'Left'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Left'});await wait(150);assert.equal(state.more.chatEffort,'extra');
 for(let i=0;i<5;i++){await click('.effort-stops button:nth-child('+(i+1)+')');assert.equal(state.more.chatEffort,['fast','basic','heavy','extra','max'][i]);}await click('.effort-stops button:nth-child(2)');
 await js(`document.querySelector('#c-effort-toggle').click()`);await wait(90);assert.equal(await js(`document.querySelector('#c-effort-panel').hidden`),false);assert(await js(`document.querySelector('#c-effort-panel').getAnimations().some(a=>a.effect.getTiming().easing.includes('cubic-bezier')&&Number(a.effect.getKeyframes().at(-1).opacity)===0)`));await js(`Promise.all(document.querySelector('#c-effort-panel').getAnimations().map(a=>a.finished.catch(()=>{})))`);assert.equal(await js(`document.querySelector('#c-effort-panel').hidden`),true);
 const trigger=await rect('#c-effort-toggle');await drag(trigger.x+trigger.width/2,trigger.y+trigger.height/2,1000,trigger.y-80);assert.equal(state.more.chatEffort,'max');await click('#c-effort-toggle');
 await js(`document.querySelector('#c-input').value='Тест нового поля ввода';document.querySelector('#c-form').requestSubmit()`);await wait(250);assert(history.some(m=>m.content==='Тест нового поля ввода'));
 await click('#c-sidebar-toggle');await wait(250);assert.equal(await js(`document.querySelector('#c-sidebar').inert`),true);
 await click('#c-new');await shot('chat-empty');
 win.setSize(720,850);await wait(250);await click('#c-effort-toggle');await shot('chat-narrow');
 assert(await js(`document.documentElement.scrollWidth<=innerWidth`));
 assert(await js(`(()=>{const r=document.querySelector('#c-form').getBoundingClientRect(),p=document.querySelector('#c-effort-panel').getBoundingClientRect();return r.bottom<innerHeight&&p.left>=0&&p.right<=innerWidth})()`));
 assert.deepEqual(errors,[]);win.destroy();console.log('Workspace passed: pointer menu scrolling and swipe, sidebar, held slider persistence, chat input, keyboard and narrow layout. Screenshots: '+temp);app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
