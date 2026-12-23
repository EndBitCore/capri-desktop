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
  if (action === 'set' && arg.key === 'micReplyDelay') state.hearing.replyDelay = arg.value;
  else if (action === 'set') state.more[arg.key] = arg.value;
  return { ok: true, state };
});
for (const [channel, value] of Object.entries({
  'local-agent:state': { running: false, tasks: [] }, 'mf:chatHistory': history,
  'mf:threads': { active: 'preview', threads: [{ id: 'preview', title: 'Проверка Capri', count: 2, updated: Date.now() }] },
  'mf:thoughts': [], 'mf:thinking': null, 'mf:heardLog': [], 'extensions:list': { skills: [{ id: 'sample', name: 'Проверка скилла', description: 'Инструкция для задачи', builtin: true, enabled: true }], plugins: [{ id: 'system', name: 'Система', description: 'Встроенные инструменты', builtin: true, enabled: true },{id:'capri-checkers-plugin',name:'Шашки с Capri',enabled:true,builtin:false,view:true,tools:[],viewSize:{width:600,height:620}}] },
})) ipcMain.handle(channel, () => value);
ipcMain.handle('code:generate', (_event, request) => ({code:'console.log("hello");',model:request.model}));
ipcMain.on('mf:ready', event => event.sender.send('mf:visible'));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1120, height: 880, show: false, webPreferences: {
    preload: path.join(__dirname, '../src/mainframe-preload.js'), contextIsolation: true, sandbox: true,
    offscreen: true, backgroundThrottling: false,
  } });
  win.webContents.on('console-message', (_event, level, message, line, source) => { if (level >= 3) errors.push(`${source}:${line} ${message}`); });
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, callback) => callback({ cancel: true }));
  await win.loadFile(path.join(__dirname, '../src/renderer/mainframe.html'));
  const js = code => win.webContents.executeJavaScript(code).catch(error => { throw new Error(`${error.message}\nExpression: ${code}\nRenderer: ${errors.join('\n')}`); });
  const waitFor = async expression => {
    for (let attempt = 0; attempt < 20; attempt++) {
      if (await js(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 75));
    }
    assert.fail(`UI condition did not become true: ${expression}`);
  };
  // Let ES modules and the opening transition finish; no network or model calls.
  await new Promise(resolve => setTimeout(resolve, 1300));
  assert.equal(await js("document.querySelectorAll('#tabs button').length > 0"), true, errors.join('\n'));
  for (const page of ['chat', 'settings']) {
    await js("document.querySelector('#tabs button.key.next').click()");
    for (let wait = 0; wait < 12 && await js(`document.querySelector('.page[data-page="${page}"]').hidden`); wait++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(await js(`document.querySelector('.page[data-page="${page}"]').hidden`), false, `${page}: ${errors.join('\n')}`);
    if (page === 'chat') {
      assert.equal(await js("document.querySelector('#chat-tab-dialog').closest('.chat-heading') !== null"), true);
      await js("document.querySelector('#chat-tab-code').click(); document.querySelector('#code-request').value='Напиши код'; document.querySelector('#code-generate').click()");
      assert.equal(await js("document.querySelector('#chat-tab-code').getAttribute('aria-selected')"), 'true');
      await new Promise(resolve => setTimeout(resolve, 150));
      assert.equal(await js("document.querySelector('#code-workspace').hidden"), false);
      assert.equal(await js("document.querySelector('#code-editor').value"), 'console.log("hello");');
      await js("document.querySelector('#code-editor').value='const answer = 42;\\nconsole.log(answer);'; document.querySelector('#code-editor').dispatchEvent(new Event('input'))");
      assert.equal(await js("document.querySelector('#code-lines').textContent"), '1\n2');
      await js("document.querySelector('#code-find').value='answer'; document.querySelector('#code-editor').setSelectionRange(0,0); document.querySelector('#code-find-next').click()");
      assert.equal(await js("document.querySelector('#code-editor').value.slice(document.querySelector('#code-editor').selectionStart,document.querySelector('#code-editor').selectionEnd)"), 'answer');
      await js("document.querySelector('#code-replace').value='result'; document.querySelector('#code-replace-one').click()");
      assert.equal(await js("document.querySelector('#code-editor').value.startsWith('const result')"), true);
      await js("document.querySelector('#code-undo').click()");
      assert.equal(await js("document.querySelector('#code-editor').value.startsWith('const answer')"), true);
      await js("document.querySelector('#code-redo').click()");
      assert.equal(await js("document.querySelector('#code-editor').value.startsWith('const result')"), true);
      await js("document.querySelector('#code-new').click()");
      assert.equal(await js("document.querySelector('#code-editor').value"), '');
      await js("document.querySelector('#code-file-tabs .code-file-tab').click()");
      assert.equal(await js("document.querySelector('#code-editor').value.startsWith('const result')"), true);
      fs.writeFileSync(path.join(temp, 'code.png'), (await win.webContents.capturePage()).toPNG());
      await js("document.querySelector('#chat-tab-dialog').click()");
      assert.equal(await js("document.querySelector('#code-workspace').hidden"), true);
      await new Promise(resolve => setTimeout(resolve, 220));
      await js("document.documentElement.dataset.theme='capri'");
      fs.writeFileSync(path.join(temp, 'chat-capri.png'), (await win.webContents.capturePage()).toPNG());
      await js("document.documentElement.dataset.theme='nightcity'");
    }
    await js('document.fonts.ready');
    fs.writeFileSync(path.join(temp, `${page}.png`), (await win.webContents.capturePage()).toPNG());
  }
  const categories = await js("[...document.querySelectorAll('#settings-sections button')].map(button => button.querySelector('b').textContent.trim())");
  assert.deepEqual(categories, ['Все настройки', 'Мозг и LLM', 'Голос и слух', 'Экран и руки', 'Капри и облик', 'Скиллы и плагины', 'Клавиши и загрузки', 'Разработчику']);
  await js("[...document.querySelectorAll('#settings-sections button')].find(button => button.querySelector('b').textContent.trim() === 'Разработчику').click()");
  await waitFor("!document.querySelector('#sec-developer').hidden");
  assert.equal(await js("document.getElementById('personality')"), null);
  assert.deepEqual(await js("[...document.querySelector('#dialog-style').options].map(option=>option.value)"), ['capri','sweet','neutral','strict','none']);
  for (const [key, toggle, value] of [['llmTemperature','llmTemperatureOn',125], ['llmRepeatPenalty','llmRepeatOn',40]]) {
    assert.equal(await js(`document.getElementById('${key}').matches(':disabled')`), true);
    assert.equal(await js(`getComputedStyle(document.getElementById('${key}').closest('fieldset')).opacity`), '0.4');
    state.more[toggle] = true; win.webContents.send('mf:changed');
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal(await js(`document.getElementById('${key}').matches(':disabled')`), false);
    await js(`{const input=document.getElementById('${key}'); input.value=${JSON.stringify(value)}; input.dispatchEvent(new Event('change'));}`);
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal(state.more[key], value);
    state.more[toggle] = false; win.webContents.send('mf:changed');
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal(await js(`document.getElementById('${key}').matches(':disabled')`), true);
    assert.equal(await js(`document.getElementById('${key}').value`), String(value));
  }
  assert.equal(await js("document.querySelector('[data-llm-controls] h3').textContent"), 'Параметры модели');
  assert.equal(await js("document.body.textContent.includes('Нагрузка на ПК')"), false);
  assert.equal(await js("document.getElementById('llmReasoning').disabled"), true, 'Unsupported native reasoning must be marked unavailable');
  for (const [key,value] of [['llmMaxTokens',8192],['llmReasoning','high'],['llmThinkingDisplay','expanded']]) {
    await js(`{const input=document.getElementById('${key}'); input.value=${JSON.stringify(value)}; input.dispatchEvent(new Event('change'));}`);
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal(state.more[key], value);
  }
  await js("document.querySelector('#settings-sections button[data-group=voice]').click()");
  await waitFor("document.querySelector('#mic-reply-delay').closest('.field').getClientRects().length > 0");
  assert.equal(await js("document.querySelector('#mic-reply-delay').closest('.field').previousElementSibling.firstElementChild.textContent"), 'Режим микрофона');
  await js("{ const control = document.querySelector('#mic-reply-delay'); control.value = '3'; control.dispatchEvent(new Event('change')); }");
  await waitFor("document.querySelector('#mic-reply-delay').value === '3' && document.querySelector('#mic-reply-delay').closest('.field').textContent.includes('3 с')");
  assert.equal(state.hearing.replyDelay, 3);
  await js("[...document.querySelectorAll('#settings-sections button')].find(button => button.querySelector('b').textContent.trim() === 'Экран и руки').click()");
  assert.equal(await js("[...document.querySelectorAll('#watch select')].some(select=>[...select.options].some(option=>option.value==='Heretic') && [...select.options].some(option=>option.textContent.includes('нет mmproj')))"),true);
  for (const [label, category, selector] of [
    ['Скиллы и плагины', 'skills', '[data-cat="skills"]'],
    ['Все настройки', 'all', '#sec-developer'],
  ]) {
    await js(`{ const button=[...document.querySelectorAll('#settings-sections button')].find(button => button.querySelector('b').textContent.trim() === ${JSON.stringify(label)}); button.click(); document.querySelector('main').scrollTop=0; }`);
    await waitFor(`document.querySelector(${JSON.stringify(selector)})?.hidden === false`);
    await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await js("document.querySelector('main').scrollTop=0");
    win.webContents.invalidate();
    await new Promise(resolve => setTimeout(resolve, 100));
    fs.writeFileSync(path.join(temp, `${category}.png`), (await win.webContents.capturePage()).toPNG());
  }
  for (const mode of ['fast', 'basic', 'heavy']) {
    await js(`(() => {
      const effort = document.querySelector('#speed select');
      effort.value = '${mode}';
      effort.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(state.more.chatEffort, mode);
    assert.equal(await js(`document.querySelector('#speed select').value`), mode);
  }
  state.more.motion = 'reduced'; win.webContents.send('mf:changed');
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(await js('document.documentElement.dataset.motion'), 'reduced');
  assert.ok(!errors.length, errors.join('\n'));
  console.log(`UI smoke passed: pages, mode controls, reduced motion. Screenshots: ${temp}`);
  win.destroy(); app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
setTimeout(() => { console.error('UI smoke timed out'); app.exit(1); }, 20000).unref();
