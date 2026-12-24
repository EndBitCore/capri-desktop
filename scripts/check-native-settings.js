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
  more: { motion: process.argv.some(arg => ['--workflows', '--nightcity'].includes(arg)) ? 'reduced' : 'full', chatEffort: 'basic', theme: process.env.CAPRI_UI_THEME || 'nightcity', scale: .6, fps: '60', rest: 'corner',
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
 assert.equal(await js(`document.querySelector('[data-page="settings"]').hidden`), false);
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
  assert.equal((await shape()) === nightCity, id === 'nightcity');
  assert.deepEqual(win.getBounds(), bounds);
 }
 win.setSize(680, 540);
 await wait(100);
 assert.equal(await js(`document.documentElement.scrollWidth <= innerWidth`), true);
 win.webContents.send('mf:goto', 'timers');
 await wait(100);
 await js(`document.querySelector('#tabs [data-page="main"]').click()`);
 win.webContents.send('mf:goto', 'timers');
 await wait(100);
 assert.equal(await js(`document.querySelector('[data-page="timers"]').hidden`), false);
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
const memoryCheck = process.argv.includes('--memory-and-arrival');
const mood = require('../src/main/mood-state').createMoodState();
ipcMain.handle('mf:mood', () => mood.snapshot());
let moodPress;
if (memoryCheck) {
 const { createMemoryStore } = require('../src/main/memory-store');
 const store = createMemoryStore({ dir: () => path.join(temp, 'archive') });
 history.splice(0, history.length,
  { role: 'user', content: 'Запомни проект Маяк', t: new Date(2026, 11, 13, 14).getTime(), threadId: 'preview' },
  { role: 'assistant', content: 'Поболтаем про музыку?', t: new Date(2026, 11, 22, 14).getTime(), threadId: 'preview' });
 store.save({ history });
 state.more.theme = 'capri';
 state.more.motion = 'full';
 state.notes = [{ id: 'my-note', subject: 'user', kind: 'projects', text: 'Проект Маяк', pinned: true,
  sourceMessageId: history[0].t + ':user', at: Date.now() },
 { id: 'old-note', subject: 'user', kind: 'plans', text: 'Старый план', status: 'archived', at: 1 }];
 ipcMain.handle('mf:noteSource', (_event, id) => {
  const note = state.notes.find(item => item.id === id);
  return note?.sourceMessageId ? store.messageRef(note.sourceMessageId) : null;
 });
 ipcMain.handle('mf:threadSwitch', (_event, threadId) => ({
  active: threadId,
  threads: [{ id: 'preview', title: 'Проверка Capri', count: history.length, updated: history.at(-1).t }],
 }));
 ipcMain.handle('mf:mood-test', (_event, kind, blend, strength) => {
  moodPress = { kind, blend, strength };
  mood.test(kind, blend, strength);
  return mood.snapshot();
 });
 app.on('will-quit', () => store.close());
}
// Embedded dashboard widgets also start when opening the settings panel.
for (const [channel, reply] of Object.entries({
 timer: state.reminders,
 diskUsage: { used: 80 * 1024 ** 3, free: 170 * 1024 ** 3, total: 250 * 1024 ** 3 },
 systemUsage: { cpuPercent: 20, memoryUsed: 8 * 1024 ** 3, memoryTotal: 16 * 1024 ** 3, uptime: 3600 },
 windowControl: {},
 notes: [],
 state: { items: [], tabs: [{ id: 'main', name: 'Capri-chip' }] },
})) {
 ipcMain.handle('backpack:' + channel, () => reply);
}
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1120,height:880,show:false,webPreferences:{offscreen:true,preload:path.join(__dirname,'../src/mainframe-preload.js'),contextIsolation:true,sandbox:true}});
 win.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});await win.loadFile(path.join(__dirname,'../src/renderer/mainframe.html'));const js=async code=>{try{return await win.webContents.executeJavaScript(code);}catch(error){console.error('Failed UI expression:',code);throw error;}},wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));await wait(850);
 const pageTab=async name=>{
  for(let attempt=0;attempt<8;attempt++){
   if(await js(`Boolean(document.querySelector('#tabs button[data-page="${name}"]'))`)){await js(`document.querySelector('#tabs button[data-page="${name}"]').click()`);await wait(100);return;}
   await js(`document.querySelector('#tabs .next').click()`);await wait(120);
  }
  throw Error('Missing page tab: '+name);
 };
 if (process.argv.includes('--nightcity')) {
  const shellBackground = () => js(`getComputedStyle(document.querySelector('#capri-shell')).backgroundImage`);
  assert.equal(await js(`document.documentElement.dataset.theme`), 'nightcity');
  assert.match(await shellBackground(), /rgb\(104, 27, 34\)/);
  assert.match(await js(`getComputedStyle(document.querySelector('#capri-shell')).clipPath`), /^polygon\(0px 12px, 12px 0px/);
  assert.equal(await js(`document.querySelector('#device select').tagName`), 'SELECT');
  for (const pane of ['main', 'chat', 'vault', 'notes', 'settings']) {
   await pageTab(pane);
   assert.equal(await js(`document.querySelector('[data-page="${pane}"].page').hidden`), false);
   if (pane === 'chat') {
    assert.equal(await js(`(() => {
     const sidebar = document.querySelector('#c-sidebar').getBoundingClientRect();
     const messages = document.querySelector('.chat-conversation').getBoundingClientRect();
     return messages.left >= sidebar.right && messages.width > sidebar.width;
    })()`), true);
   }
   win.webContents.invalidate();
   await wait(100);
   await capture(win, 'nightcity-' + pane + '.png');
  }
  await js(`document.querySelector('#settings-sections button[data-group="look"]').click()`);
  const trigger = "document.querySelector('#m-look .capri-select-trigger')";
  for (const [index, theme] of ['capri', 'nightcity'].entries()) {
   await js(`${trigger}.click(); document.querySelector('[role=listbox]:popover-open').children[${index}].click()`);
   await wait(120);
   assert.equal(await js(`document.documentElement.dataset.theme`), theme);
   assert.equal((await shellBackground()).includes('rgb(104, 27, 34)'), theme === 'nightcity');
   assert.equal(await js(`document.querySelector('#tabs [data-page="settings"]').getAttribute('aria-selected')`), 'true');
  }
  await pageTab('notes');
  for (const [tab, panel] of [['memory', '#memory-card'], ['role', '.page[data-page="role"]']]) {
   await js(`document.querySelector('#persona-subnav [data-personatab="${tab}"]').click()`);
   assert.equal(await js(`document.querySelector('${panel}').hidden`), false);
   assert.equal(await js(`document.querySelector('${panel}').getBoundingClientRect().height > 100`), true);
   assert.equal(await js(`document.querySelector('#mood-card').hidden`), true);
   win.webContents.invalidate();
   await wait(100);
   await capture(win, 'nightcity-' + tab + '.png');
  }
  win.webContents.send('mf:goto', 'timers');
  await wait(120);
  assert.equal(await js(`document.querySelector('.timerpage').hidden`), false);
  await capture(win, 'nightcity-timers.png');
  win.setSize(680, 540);
  await pageTab('settings');
  assert.equal(await js(`document.querySelector('#capri-window').scrollWidth <= document.querySelector('#capri-window').clientWidth`), true);
  await capture(win, 'nightcity-narrow.png');
  assert.deepEqual(errors, []);
  win.destroy();
  console.log('Night City theme passed. Screenshots: ' + temp);
  app.quit();
  return;
 }
 if(memoryCheck) {
  await pageTab('notes');
  await js("document.querySelector('[data-personatab=memory]').click()");
  await wait(200);
  assert.equal(await js("Boolean(document.querySelector('#memory-history-search'))"), false);
  assert.match(await js("document.querySelector('#notes-list').textContent"), /Проект Маяк/);
  assert.doesNotMatch(await js("document.querySelector('#notes-list').textContent"), /Поболтаем|Старый план/);
  await js("document.querySelector('[data-memory-view=archived]').click()");
  assert.match(await js("document.querySelector('#notes-list').textContent"), /Старый план/);
  await js("document.querySelector('[data-memory-view=pinned]').click()");
  await js(`(() => {
    const search = document.querySelector('#notes-search');
    search.value = 'маяк';
    search.dispatchEvent(new Event('input'));
  })()`);
  await wait(350);
  assert.match(await js("document.querySelector('#notes-list').textContent"), /Проект Маяк/);
  await js("[...document.querySelectorAll('#notes-list button')].find(button => button.textContent === 'Открыть источник').click()");
  await wait(120);
  assert.equal(await js("document.querySelector('#note-source-dialog').open"), true);
  assert.match(await js("document.querySelector('#note-source-quote').textContent"), /Запомни проект Маяк/);
  await js("document.querySelector('#note-source-chat').click()");
  await wait(300);
  assert.equal(await js("document.querySelector('.page[data-page=chat]').hidden"), false);
  assert.equal(await js("document.querySelectorAll('#c-log .chat-day-divider').length"), 2);
  assert.match(await js("document.querySelector('#c-log [aria-current=location]')?.textContent || ''"), /Запомни проект Маяк/);
  await js("document.querySelector('#c-log .msg-memory[data-saved=true]').click()");
  await wait(120);
  assert.equal(await js("document.querySelector('#memory-card').hidden"), false);
  assert.match(await js("document.querySelector('#notes-list [data-note-id=my-note]').textContent"), /Проект Маяк/);
  await js(`(() => {
   document.querySelector('[data-personatab=mood]').click();
   document.querySelector('#mood-test-blend').checked = true;
   const button = document.querySelector('[data-test-mood=joy]');
   button.setPointerCapture = () => {};
   button.dispatchEvent(new PointerEvent('pointerdown', {pointerId:1, button:0}));
  })()`);
  await wait(380);
  assert.equal(await js("document.querySelector('[data-test-mood=joy]').classList.contains('is-charging')"), true);
  await js(`document.querySelector('[data-test-mood=joy]').dispatchEvent(new PointerEvent('pointerup', {pointerId:1})); void 0;`);
  await wait(80);
  assert.equal(moodPress?.kind, 'joy');
  assert.ok(moodPress?.strength > 1);
  assert.equal(await js("document.querySelector('#mood-dominant-pct').textContent"), '100%');
  await js(`Object.defineProperty(document, 'hidden', { value: false, configurable: true }); void 0;`);
  win.webContents.send('mf:visible');
  await wait(40);
  const fade = await js(`(() => {
   const layers = document.querySelectorAll('#capri-shell > .window-arrival-silhouette');
   const animation = layers[0]?.getAnimations()[0];
   if (!animation) return null;
   animation.pause();
   const samples = [0, 220, 445, 680].map(time => {
    animation.currentTime = time;
    return Number(getComputedStyle(layers[0]).opacity);
   });
   return { layers: layers.length, samples };
  })()`);
  assert.equal(fade?.layers, 1);
  assert.ok(fade.samples.every((opacity, i, all) => i === 0 || opacity < all[i - 1]));
  await wait(780);
  assert.equal(await js("document.querySelectorAll('#capri-shell > .window-arrival-silhouette').length"), 0);
  assert.deepEqual(errors, []);
  console.log('Memory cards, both chat links, mood hold and smooth settings fade passed.');
  win.destroy();
  app.quit();
  return;
 }
 if(process.argv.includes('--click-effect')){
  await js("document.querySelector('#home-open-keys').click()");
  await wait(180);
  await js("document.querySelector('#settings-sections button[data-group=look]').click()");
  await wait(180);
  const toggle = "[...document.querySelectorAll('#m-look .switch')].find(row => row.querySelector('b').textContent === 'Эффект клика').querySelector('input')";
  assert.equal(await js(toggle + '.checked'), true);
  for (const enabled of [false, true]) {
   await js(toggle + '.click()');
   await wait(150);
   assert.equal(state.more.clickEffect, enabled);
   assert.equal(await js(toggle + '.checked'), enabled);
  }
  if (state.more.theme === 'capri') {
   const brand = await js(`(() => {
    const header = document.querySelector('.bar-brand');
    const label = document.querySelector('#crown-model-text');
    const accent = getComputedStyle(header, '::after');
    return { clip: getComputedStyle(header).clipPath, accent: accent.content, label: label.textContent.trim() };
   })()`);
   assert.match(brand.clip, /^polygon/);
   assert.equal(brand.accent, 'none');
   assert.ok(brand.label);
   const count = "(() => { const c = document.querySelector('.brand-glitter'); return c ? c.getContext('2d').getImageData(0,0,c.width,c.height).data.filter((v,i)=>i%4===3 && v).length : 0 })()";
   const density = "document.querySelector('[data-key=glitterAmount]')";
   const before = await js(count);
   await js(density + ".value=200; " + density + ".dispatchEvent(new Event('change'))");
   await wait(150);
   assert.ok(await js(count) > before);
   const sparkles = "[...document.querySelectorAll('#m-look .switch')].find(row => row.querySelector('b').textContent === 'Блёстки Капри').querySelector('input')";
   await js(sparkles + '.click()');
   await wait(150);
   assert.equal(await js(count), 0);
   await js(sparkles + '.click()');
   await wait(150);
   assert.ok(await js(count) > 0);
   await capture(win, 'capri-settings-brand.png');
  }
  win.destroy();
  console.log('Click effect toggled off and back on in Appearance. Profile: ' + temp);
  app.quit();
  return;
 }
 if(process.argv.includes('--workflows')){
  await pageTab('settings');
  await js(`(() => {const button=document.querySelector('[data-page="settings"] button[data-group="ext"]');if(!button)throw Error('Missing extension settings navigation');button.click();})()`);
  await wait(250);
  assert.equal(await js(`document.querySelector('[data-cat="builtin-plugins"]').hidden`),false);
  assert.equal(await js(`document.querySelectorAll('#builtin-plugin-list .extension-item').length`),6);
  await js(`document.querySelector('#builtin-plugin-list .extension-item button').click()`);
  await wait(250);
  assert.equal(workflowRegistry.enabled('plugin','builtin-research'),false);
  assert.equal(await js(`document.querySelector('#builtin-plugin-list .extension-item button').textContent`),'Выключен');
  await js(`document.querySelector('#settings-layout-toggle').click()`);
  await wait(700);
  for(let attempt=0;attempt<5;attempt++){
   if(await js(`Boolean(document.querySelector('#settings-h-secondary button[data-sub="builtin-plugins"]'))`))break;
   await js(`document.querySelector('#settings-h-secondary .next').click()`);
   await wait(100);
  }
  await js(`document.querySelector('#settings-h-secondary button[data-sub="builtin-plugins"]').click()`);
  await wait(150);
  assert.equal(await js(`document.querySelector('[data-cat="builtin-plugins"]').hidden`),false);
  assert.equal(await js(`document.querySelector('[data-cat="plugins"]').hidden`),true);
  await js(`document.querySelector('#builtin-plugin-list .extension-item button').click()`);
  await wait(250);
  assert.equal(workflowRegistry.enabled('plugin','builtin-research'),true);
  assert.deepEqual(errors,[]);
  win.destroy();console.log('Built-in plugin settings passed in both layouts, including persisted switches.');app.quit();return;
 }
 if (process.argv.includes('--capri-controls')) {
  await checkCapriControls(win, js, wait);
  assert.deepEqual(errors, []);
  win.destroy();
  console.log('Capri controls passed.');
  app.quit();
  return;
 }
 for(let i=0;i<5;i++){if(await js(`Boolean(document.querySelector('#tabs button[data-page="chat"]'))`)){await js(`document.querySelector('#tabs button[data-page="chat"]').click()`);break;}await js(`document.querySelector('#tabs .next').click()`);await wait(120);}await wait(300);
 assert.equal(await js(`Boolean(document.querySelector('.chat-thoughts'))`),true);
 await js(`document.querySelector('.chat-thoughts summary').click()`);await wait(250);assert.equal(await js(`document.querySelector('.chat-thoughts').open`),true);assert(await js(`document.querySelector('.chat-thoughts pre').getBoundingClientRect().height>0`));
 assert.match(await js(`document.querySelector('.chat-thoughts').textContent`),/Черновик модели/);
 await capture(win,'thoughts.png');
 for(let attempt=0;attempt<5;attempt++){if(await js(`Boolean(document.querySelector('#tabs button[data-page="settings"]'))`)){await js(`document.querySelector('#tabs button[data-page="settings"]').click()`);break;}await js(`document.querySelector('#tabs .next').click()`);await wait(220);}await wait(450);
 assert.equal(await js(`document.querySelector('[data-page="settings"]').hidden`),false);
 await pageTab('notes');
 await js(`document.querySelector('#persona-subnav button[data-personatab="role"]').click()`);
 await wait(80);
 assert.equal(await js(`document.querySelector('[data-page="role"]').hidden`),false);
 assert.equal(await js(`document.querySelectorAll('#role-mode [role=tab]').length`),2);
 assert.equal(await js(`document.querySelectorAll('.role-style-control button.cp-arr').length`),2);
 assert.equal(await js(`document.querySelectorAll('.role-style-control .cp-pips').length`),1);
 await js(`document.querySelector('#role-tab-role').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}))`);
 assert.equal(await js(`document.querySelector('#role-panel').hidden && !document.querySelector('#character-panel').hidden`),true);
 assert.equal(await js(`document.activeElement.id`),'role-tab-character');
 await js(`document.querySelector('#role-tab-role').click()`);
 assert.equal(await js(`!document.querySelector('#role-panel').hidden && document.querySelector('#character-panel').hidden`),true);
 assert.equal(await js(`Boolean(document.querySelector('.dialog-style-cards,.dialog-style-card'))`),false);
 assert.deepEqual(await js(`Array.from(document.querySelector('#dialog-style').options).map(e=>[e.value,e.textContent])`),[['capri','Основная'],['sweet','Милая'],['neutral','Нейтральная'],['strict','Строгая'],['sarcastic','Саркастичная']]);
 await js(`(() => {const select=document.querySelector('#dialog-style');select.value='strict';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);await wait(80);assert.equal(state.more.dialogStyle,'strict');
 assert.equal(await js(`document.querySelector('#dialog-style').value`),'strict');
 assert.equal(await js(`document.querySelector('#dialog-style-description').textContent.includes('Сдержанная')`),true);
 await capture(win,'dialog-styles.png');
 await js(`(() => {const select=document.querySelector('#dialog-style');select.value='sarcastic';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);await wait(80);assert.equal(state.more.dialogStyle,'sarcastic');
 assert.equal(await js(`document.querySelector('#role').disabled || document.querySelector('#character').disabled || document.querySelector('#role-save').disabled`),false);
 assert.match(await js(`document.querySelector('#role-example-text').textContent`),/Блестящий план\. Шанс, что ничего не сломается, почти не нулевой\./);
 await js(`(() => {const select=document.querySelector('#dialog-style');select.value='strict';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);await wait(80);
 assert.equal(await js(`document.querySelector('#role').disabled`),false);
 assert.equal(await js(`document.querySelector('#reply').textContent.includes('Окно памяти')`),false);
 assert.equal(await js(`document.querySelector('#reply-how .switch').textContent.includes('Подготовка текста к озвучке')`),true);
 await pageTab('settings');
 assert.equal(await js(`Boolean(document.querySelector('#c-deep-mode'))`),false);
 assert.equal(await js(`/Большая задача|Large task|deepMode|deepProvider|deepModel/i.test(document.querySelector('#reply-advanced').textContent)`),false);
 assert.equal(await js(`Boolean(document.querySelector('[data-cat="archive"],#conversation-storage,#archive-storage,[data-key="searchProvider"],[data-key="searxngUrl"],[data-key="searchFallback"]'))`),false);
 assert.deepEqual(await js(`Array.from(document.querySelector('#llmMaxTokens').options,o=>o.value)`),['0','1024','2048','4096','8192','16384','32768']);
 await js(`(() => {const select=document.querySelector('#llmMaxTokens');select.value='2048';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);await wait(80);assert.equal(state.more.llmMaxTokens,2048);
 const categories=await js(`Array.from(document.querySelectorAll('#settings-sections button')).map(b=>b.querySelector('b').textContent)`);
 for(const name of categories){await js(`Array.from(document.querySelectorAll('#settings-sections button')).find(b=>b.querySelector('b').textContent===${JSON.stringify(name)}).click()`);await wait(40);assert(await js(`document.documentElement.scrollWidth<=innerWidth`),name);const missing=await js(`Array.from(document.querySelectorAll('.settings-content section:not([hidden]) input[type=range]')).filter(e=>!e.closest('.native-range')).length`);assert.equal(missing,0,name);}
 const pick=async name=>{await js(`Array.from(document.querySelectorAll('#settings-sections button')).find(b=>b.querySelector('b').textContent.includes(${JSON.stringify(name)})).click()`);await wait(80);};
 await pick('Экран и руки');await js(`Array.from(document.querySelectorAll('#hands .switch')).find(e=>e.textContent.includes('Поиск в личном браузере')).click()`);await wait(80);assert.equal(state.more.browserOnlySearch,true);
 await pick('Клавиши');
 for(let i=0;i<7;i++){await js(`Array.from(document.querySelectorAll('#m-keys button')).find(b=>b.textContent.includes('Добавить бинд')).click()`);await wait(60);}
 assert.equal(await js(`document.querySelectorAll('.quick-bind').length`),7);
 await js(`window.row=document.querySelector('.quick-bind');window.kind=row.querySelector('select');kind.value='action';kind.dispatchEvent(new Event('change'))`);await wait(80);assert.equal(state.more.quickBinds[0].value,'browser');
 await js(`document.querySelector('.quick-bind button[title="Удалить бинд"]').click()`);await wait(80);assert.equal(state.more.quickBinds.length,6);
 await capture(win,'bindings.png');
 await pick('Капри и облик');await capture(win,'behaviour.png');
 const before=await js(`Array.from(document.querySelectorAll('#m-habits .switch')).find(e=>e.textContent.includes('Музыкальный мини-плеер')).querySelector('input').checked`);
 await js(`Array.from(document.querySelectorAll('#m-habits .switch')).find(e=>e.textContent.includes('Музыкальный мини-плеер')).click()`);await wait(80);assert.equal(state.more.browserMiniPlayer,!before);
 await pick('Голос и слух');const disabled=await js(`document.querySelector('.settings-content input[data-key=micBoost]')===null`);
 if(!disabled){await js(`window.range=document.querySelector('.settings-content input[data-key=micBoost]');window.valueBefore=Number(range.value);(() => {const button=range.closest('.native-range').querySelector('button:last-child');if(button)button.click();else{range.stepUp();range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new Event('change',{bubbles:true}));}})()`);await wait(80);assert(await js(`Number(document.querySelector('.settings-content input[data-key=micBoost]').value)>valueBefore`));}
 await js(`document.querySelector('.voice-cartridges').scrollIntoView({block:'center'})`);await wait(100);
 await capture(win,'voice-cartridges.png');
 await js(`document.querySelector('[data-voice-choice=custom]').closest('.voice-cartridge').click()`);await wait(100);
 assert.equal(state.voice.choice,'custom');
 assert.equal(await js(`document.querySelectorAll('#voice-box .voice-sample-box').length`),1);
 assert.equal(await js(`document.querySelector('.voice-advanced').open`),false);
 assert.equal(await js(`document.querySelector('.voice-advanced').open`),false);
 assert.equal(await js(`document.querySelectorAll('#voice-box input[type=password]').length`),1);
 assert.equal(await js(`document.querySelector('#voice-box input[data-key=voiceBackend]')===null`),true);
 await js(`document.querySelector('.voice-cartridges').scrollIntoView({block:'center'})`);await wait(100);
 await capture(win,'voice-auto.png');
 assert.equal(await js(`document.getElementById('audio-devices').previousElementSibling.id`),'ears-models');
 await js(`navigator.mediaDevices.enumerateDevices=async()=>[{kind:'audiooutput',deviceId:'test-output',label:'Test speakers'}];document.querySelector('#audio-devices .audio-device-refresh').click()`);await wait(100);
 await js(`(() => {const out=document.getElementById('settings-output');out.value='test-output';out.dispatchEvent(new Event('change'));})()`);await wait(100);
 assert.equal(state.hearing.outputDeviceId,'test-output');
 await js(`(() => {const out=document.getElementById('settings-output');out.value='';out.dispatchEvent(new Event('change'));})()`);await wait(100);
 assert.equal(state.hearing.outputDeviceId,'');
 assert.equal(await js(`(async()=>{const ctx=new AudioContext({sinkId:''});try {await ctx.setSinkId('');return true;}finally {await ctx.close();}})()`),true);
 await js(`(() => {const mode=document.querySelector('#ears-tune select');mode.value='custom';mode.dispatchEvent(new Event('change'));})()`);await wait(150);
 assert.equal(state.hearing.listen,'custom');
 assert.equal(await js(`(() => {const block=document.querySelector('.wake-words-field'), mode=document.querySelector('#ears-tune > .field');return block?.previousElementSibling===mode && block.querySelector('input').getBoundingClientRect().height>0;})()`),true);
 await js(`(() => {const input=document.querySelector('.wake-word-editor input');input.value='Астра';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));})()`);await wait(150);
 assert.deepEqual(state.hearing.wakeWords,['астра']);
 assert.equal(await js(`document.querySelector('.wake-word-tag span').textContent`),'астра');
 await js(`document.querySelector('.wake-word-editor').scrollIntoView({block:'center'})`);await wait(100);
 assert.equal(await js(`getComputedStyle(document.querySelector('.wake-word-editor input')).backgroundColor`),'rgba(0, 0, 0, 0)');
 await capture(win,'wake-words.png');
 await js(`document.querySelector('.wake-word-tag button').click()`);await wait(150);
 assert.deepEqual(state.hearing.wakeWords,[]);
 await capture(win,'hearing.png');win.setSize(720,850);await wait(150);assert(await js(`document.documentElement.scrollWidth<=innerWidth`));await capture(win,'narrow.png');
 assert.deepEqual(errors,[]);win.destroy();console.log('Native settings passed: all categories, shared ranges, switches, saved values and narrow layout. '+(process.argv.includes('--no-screenshots')?'Screenshots skipped.':'Screenshots: '+temp));app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
