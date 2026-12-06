'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');

const rendererDir = path.join(__dirname, '..', 'src', 'renderer');
const designPreviewPath = path.join(__dirname, '..', 'design', 'capri', 'preview.html');
const preloadsDir = path.join(__dirname, '..', 'src');
const shotsDir = process.env.CAPRI_THEME_SHOTS || '';
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

let currentTheme = 'capri';
const pageErrors = [];
app.on('window-all-closed', () => {});

async function saveShot(win, name) {
  if (!shotsDir) return;
  const img = await win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true });
  fs.writeFileSync(path.join(shotsDir, `${name}.png`), img.toPNG());
}

function createWindow(preloadName, size = { width: 1120, height: 780 }, transparent = false) {
  const win = new BrowserWindow({
    ...size,
    show: Boolean(shotsDir),
    frame: false,
    transparent,
    backgroundColor: transparent ? '#00000000' : '#0E0916',
    webPreferences: {
      offscreen: Boolean(shotsDir),
      preload: preloadName ? path.join(preloadsDir, preloadName) : undefined,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3) pageErrors.push(`[${preloadName || 'win'}] console error: ${message}`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    pageErrors.push(`[${preloadName || 'win'}] render gone: ${details.reason}`);
  });
  return win;
}

function makeMainframeState() {
  return {
    lang: 'ru',
    version: '0.9.33',
    provider: 'capri',
    platform: 'win32',
    customUrl: '',
    providers: [
      { id: 'capri', label: 'Capri brain — Gemma 4 on this PC', local: true },
      { id: 'gemini', label: 'Google Gemini', keyed: true, hasKey: false },
    ],
    model: 'gemma-4-e4b',
    models: ['gemma-4-e4b'],
    local: [],
    brain: 'on',
    missing: [],
    downloading: null,
    capri: { visible: true, muted: false, wander: true, possess: true, pcControl: true, fullAccess: false, jealous: false, miniDvd: false, miniUyu: false },
    device: { pick: 'auto', now: 'gpu', own: true, speed: 'fast' },
    dl: { items: [], root: 'C:\\capri-models', native: true },
    reminders: [{ id: 'r1', timer: true, at: Date.now() + 265000, text: 'Проверить сборку Capri' }],
    notes: [
      { id: 'n1', subject: 'user', text: 'Предпочитает чёткие и лаконичные ответы без воды.', source: 'manual', at: Date.now() },
      { id: 'n2', subject: 'capri', text: 'Отвечает живо, в характере Capri.', source: 'dialogue', at: Date.now() },
    ],
    more: {
      motion: 'full',
      chatEffort: 'basic',
      theme: currentTheme,
      scale: 0.6,
      fps: '60',
      rest: 'corner',
      replyLen: 'normal',
      chatMemory: 20,
      memorySteps: [10, 20, 40],
      chatIdle: 60,
      lang: 'ru',
      langs: [{ id: 'ru', name: 'Русский', english: 'Russian' }],
      assistants: [],
      shortcuts: {},
      quickBinds: [],
      role: '',
      character: '',
      personality: 'capri',
      dialogStyle: 'neutral',
      adultMode: false,
      allowSwearing: true,
      answerCheck: true,
      talkCheck: false,
      screens: 1,
      chatWeb: true,
    },
    hearing: { listen: 'off', micId: '', model: 'gigaam3', using: '', models: { gigaam3: false }, sens: 'normal', pause: 0.7, gate: 0, boost: 100, clean: true, barge: 'clear' },
    watch: { see: 'asked', hands: true, commentary: 'off', commentEvery: 45, visionModel: '', visionModels: [] },
    voice: { on: false, model: 's2.1-pro', lang: 'auto', smooth: true, sfx: 70 },
    keys: { hotkey: 'Ctrl+Alt+C', talk: 'Ctrl+Alt+Space', stop: 'F8', fix: 'Ctrl+Alt+E', mouse: 'off', textMenu: false },
  };
}

function installMocks() {
  ipcMain.handle('mf:state', () => makeMainframeState());
  ipcMain.handle('mf:mics', () => []);
  ipcMain.handle('mf:agent-state', () => ({ running: false }));
  ipcMain.handle('local-agent:state', () => ({ running: false, tasks: [] }));
  ipcMain.handle('mf:mood', () => ({ affinity: 60, mood: 'спокойная' }));
  ipcMain.handle('mf:chatHistory', () => []);
  ipcMain.handle('mf:threads', () => ({ threads: [], active: null }));
  ipcMain.handle('mf:thoughts', () => []);
  ipcMain.handle('mf:thinking', () => null);
  ipcMain.handle('mf:heardLog', () => []);
  ipcMain.handle('extensions:list', () => ({ skills: [], plugins: [] }));
  ipcMain.handle('mf:set', (_e, { key, value }) => {
    if (key === 'theme') currentTheme = value;
    for (const w of BrowserWindow.getAllWindows()) {
      w.webContents.send('mf:changed');
    }
    return makeMainframeState();
  });
  ipcMain.handle('mf:act', (_e, name, data) => {
    if (name === 'set' && data?.key === 'theme') {
      currentTheme = data.value;
      for (const w of BrowserWindow.getAllWindows()) {
        w.webContents.send('mf:changed');
      }
      return { ok: true, state: makeMainframeState() };
    }
    return { ok: true };
  });
  ipcMain.on('mf:ready', (e) => e.sender.send('mf:visible'));

  ipcMain.handle('explorer:state', () => ({
    theme: currentTheme,
    fps: '60',
    motion: 'full',
    lang: 'ru',
    cwd: process.cwd(),
    items: [
      { name: 'build-portable.log', path: path.join(process.cwd(), 'package.json'), dir: false, size: 186000, mtimeMs: Date.now() },
      { name: 'capri-cutout.png', path: path.join(process.cwd(), 'assets', 'capri', 'capri-cutout.png'), dir: false, size: 78800, mtimeMs: Date.now() },
      { name: 'mainframe.js', path: path.join(process.cwd(), 'src', 'renderer', 'js', 'mainframe.js'), dir: false, size: 96200, mtimeMs: Date.now() },
    ],
    roots: [{ name: 'Проект Capri', path: process.cwd() }],
  }));
  ipcMain.handle('explorer:list', () => ({
    cwd: process.cwd(),
    items: [
      { name: 'build-portable.log', path: path.join(process.cwd(), 'package.json'), dir: false, size: 186000, mtimeMs: Date.now() },
      { name: 'capri-cutout.png', path: path.join(process.cwd(), 'assets', 'capri', 'capri-cutout.png'), dir: false, size: 78800, mtimeMs: Date.now() },
      { name: 'mainframe.js', path: path.join(process.cwd(), 'src', 'renderer', 'js', 'mainframe.js'), dir: false, size: 96200, mtimeMs: Date.now() },
    ],
    roots: [{ name: 'Проект Capri', path: process.cwd() }],
  }));
  ipcMain.handle('explorer:roots', () => [{ name: 'Проект Capri', path: process.cwd() }]);
  ipcMain.handle('explorer:disk-map', () => ({
    items: [
      { name: 'build-portable.log', path: path.join(process.cwd(), 'package.json'), size: 186000, dir: false },
      { name: 'capri-cutout.png', path: path.join(process.cwd(), 'assets', 'capri', 'capri-cutout.png'), size: 78800, dir: false },
      { name: 'mainframe.js', path: path.join(process.cwd(), 'src', 'renderer', 'js', 'mainframe.js'), size: 96200, dir: false },
      { name: 'package.json', path: path.join(process.cwd(), 'package.json'), size: 4800, dir: false },
    ],
  }));
  ipcMain.on('explorer:window', (e, action) => { if (action === 'ready') e.sender.send('explorer:visible'); });
  ipcMain.handle('files:indexSearch', () => ({ items: [] }));

  ipcMain.handle('browser:settings', () => ({
    theme: currentTheme,
    fps: '60',
    motion: 'full',
    browserMiniPlayer: true,
    webAlways: false,
    browserOnlySearch: false,
  }));
  ipcMain.handle('browser:action', () => ({ ok: true, url: 'https://music.youtube.com', title: 'Night City Radio · Поток', tabs: [{ id: 't1', title: 'Night City Radio · Поток', active: true }] }));
  ipcMain.on('browser:window', (e, action) => { if (action === 'ready') e.sender.send('browser:visible'); });

  ipcMain.handle('mini-player:state', () => ({
    settings: { theme: currentTheme, fps: '60', motion: 'full' },
    media: { title: 'Chromashard Overdrive', artist: 'Trigger Construct', station: 'CAPRICORN FM', playing: true, duration: 214, position: 90, volume: 0.72 },
  }));
  ipcMain.on('mini-player:window', (e, action) => { if (action === 'ready') e.sender.send('mini-player:visible'); });
  ipcMain.handle('mini-player:action', () => ({ ok: true }));

  ipcMain.handle('tf:lang', () => 'ru');
  ipcMain.handle('tf:theme', () => currentTheme);

  ipcMain.handle('preview:state', () => ({
    theme: currentTheme,
    fps: '60',
    motion: 'full',
    name: 'demo.txt',
    file: 'C:\\demo.txt',
    size: 42,
    kind: 'text',
    text: 'Capri preview content',
    truncated: false,
  }));
  ipcMain.on('preview:window', (e, action) => { if (action === 'ready') e.sender.send('preview:visible'); });

  ipcMain.handle('dl:state', () => ({
    theme: currentTheme,
    lang: 'ru',
    root: 'C:\\capri-models',
    native: true,
    items: [],
  }));
  ipcMain.handle('dl:check', () => ({ ok: true }));

  // Minimal mocks for desktop overlay index.html
  ipcMain.handle('config:get', () => ({
    theme: currentTheme, lang: 'ru', visible: true, wander: false, possess: false,
    pcControl: true, muted: true, motion: 'full', fps: '60', scale: 0.6,
  }));
  ipcMain.handle('hooks:status', () => false);
  ipcMain.handle('claude:found', () => false);
  ipcMain.handle('screens:list', () => []);
  ipcMain.handle('windows:get', () => []);
  ipcMain.handle('chat:status', () => ({ ready: true, provider: 'capri', model: 'gemma-4-e4b' }));
  ipcMain.handle('chat:memory', () => []);
  ipcMain.handle('chat:summary', () => '');
  ipcMain.handle('ears:status', () => ({ ready: false }));
  ipcMain.handle('thoughts:lastTalk', () => null);
  ipcMain.handle('look:where', () => ({}));
}

async function run() {
  await app.whenReady();
  installMocks();

  // 0. Reference shots if requested
  if (shotsDir) {
    const refWin = createWindow(null, { width: 1200, height: 860 }, false);
    await refWin.loadFile(designPreviewPath);
    await new Promise((r) => setTimeout(r, 400));
    await saveShot(refWin, 'ref-home');
    await refWin.webContents.executeJavaScript(`document.querySelector('[data-tab="persona"]')?.click()`);
    await new Promise((r) => setTimeout(r, 250));
    await saveShot(refWin, 'ref-persona');
    await refWin.webContents.executeJavaScript(`document.querySelector('[data-tab="timers"]')?.click()`);
    await new Promise((r) => setTimeout(r, 250));
    await saveShot(refWin, 'ref-timers');
    await refWin.webContents.executeJavaScript(`document.querySelector('[data-tab="settings"]')?.click()`);
    await new Promise((r) => setTimeout(r, 250));
    await saveShot(refWin, 'ref-settings');
    await refWin.webContents.executeJavaScript(`document.querySelector('[data-scene="desktop"]')?.click()`);
    await new Promise((r) => setTimeout(r, 250));
    await saveShot(refWin, 'ref-desktop');
    refWin.destroy();
  }

  // 1. Mainframe checks (Capri default -> tabs/timers/persona/settings -> Night City live toggle -> back to Capri)
  const mfWin = createWindow('mainframe-preload.js', { width: 1120, height: 860 }, true);
  await mfWin.loadFile(path.join(rendererDir, 'mainframe.html'));
  await new Promise((r) => setTimeout(r, shotsDir ? 600 : 350));
  await saveShot(mfWin, 'app-home');

  const capriInfo = await mfWin.webContents.executeJavaScript(`(() => ({
    theme: document.documentElement.dataset.theme,
    stageDisplay: getComputedStyle(document.getElementById('capri-home-stage')).display,
    deckDisplay: getComputedStyle(document.querySelector('.capri-home-deck')).display,
    crownDisplay: getComputedStyle(document.querySelector('.capri-crown__logo')).display,
    crownText: document.getElementById('crown-model-text').textContent,
    tabPages: [...document.querySelectorAll('#main-tabs button.tab')].map((b) => b.dataset.page),
    tabLabels: [...document.querySelectorAll('#main-tabs button.tab')].map((b) => b.dataset.label),
    hudDisplay: getComputedStyle(document.querySelector('.hud-tl')).display,
    ctaBg: getComputedStyle(document.getElementById('home-open-chat')).backgroundColor,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }))()`);
  assert.equal(capriInfo.theme, 'capri');
  assert.notEqual(capriInfo.stageDisplay, 'none');
  assert.equal(capriInfo.deckDisplay, 'grid');
  assert.notEqual(capriInfo.crownDisplay, 'none');
  assert.equal(capriInfo.crownText, 'Gemma 4 · GPU', `Crown text mismatch: ${capriInfo.crownText}`);
  assert.ok(!/capri brain/i.test(capriInfo.crownText), 'Crown must not say Capri brain');
  assert.deepEqual(capriInfo.tabPages, ['main', 'chat', 'notes', 'timers', 'settings']);
  assert.deepEqual(capriInfo.tabLabels, ['Главная', 'Чат', 'Личность', 'Таймеры', 'Настройки']);
  assert.equal(capriInfo.hudDisplay, 'none');
  assert.equal(capriInfo.ctaBg, 'rgb(38, 255, 122)');
  assert.ok(capriInfo.scrollW <= capriInfo.innerW + 1, `Capri horizontal overflow ${capriInfo.scrollW} > ${capriInfo.innerW}`);

  // Verify Личность (Mood, Memory, Role) + Timers + Settings controls
  await mfWin.webContents.executeJavaScript(`document.querySelector('#tabs button.tab[data-page="chat"]')?.click()`);
  await new Promise((r) => setTimeout(r, 300));
  await saveShot(mfWin, 'app-chat');

  await mfWin.webContents.executeJavaScript(`document.querySelector('#tabs button.tab[data-page="notes"]')?.click()`);
  await new Promise((r) => setTimeout(r, 300));
  await saveShot(mfWin, 'app-persona-mood');
  await mfWin.webContents.executeJavaScript(`document.querySelector('#persona-subnav button[data-personatab="memory"]')?.click()`);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await mfWin.webContents.executeJavaScript(`document.getElementById('memory-card').hidden`), false);
  await saveShot(mfWin, 'app-persona-memory');
  await mfWin.webContents.executeJavaScript(`document.querySelector('#persona-subnav button[data-personatab="role"]')?.click()`);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await mfWin.webContents.executeJavaScript(`document.querySelector('.page[data-page="role"]').hidden`), false);
  await saveShot(mfWin, 'app-persona-role');

  await mfWin.webContents.executeJavaScript(`document.querySelector('#tabs button.tab[data-page="timers"]')?.click()`);
  await new Promise((r) => setTimeout(r, 300));
  const timerLayoutCheck = await mfWin.webContents.executeJavaScript(`(() => ({
    cols: getComputedStyle(document.querySelector('.timers-layout')).gridTemplateColumns.split(' ').length,
    startText: document.getElementById('reminder-start').textContent,
    dialSize: getComputedStyle(document.querySelector('.timer-dial-value')).fontSize,
  }))()`);
  assert.equal(timerLayoutCheck.cols, 2, 'Timers must be 2 columns in Capri');
  assert.equal(timerLayoutCheck.startText, 'Запустить →');
  assert.equal(timerLayoutCheck.dialSize, '40px');
  await saveShot(mfWin, 'app-timers');

  await mfWin.webContents.executeJavaScript(`document.querySelector('#tabs button.tab[data-page="settings"]')?.click()`);
  await new Promise((r) => setTimeout(r, 350));
  const settingsCheck = await mfWin.webContents.executeJavaScript(`(() => {
    const swActiveOff = document.querySelector('#reply-how .switch input:not(:checked) ~ .seg i:first-child');
    const pipOn = document.querySelector('[data-cat="brain"] .cp-pips i.on');
    const apiOpenText = document.getElementById('settings-api-open')?.textContent;
    const navLabels = [...document.querySelectorAll('#settings-sections button.settings-nav-btn b')].map((el) => ({
      text: el.textContent,
      clipped: el.scrollWidth > el.clientWidth + 1,
    }));
    const hHead = getComputedStyle(document.querySelector('.settings-nav-head')).display;
    return {
      swDisplay: swActiveOff ? getComputedStyle(swActiveOff).display : null,
      pipShadow: pipOn ? getComputedStyle(pipOn).boxShadow : null,
      apiOpenText,
      navLabels,
      hHead,
      radioCount: document.querySelectorAll('#device [role="radio"]').length,
    };
  })()`);
  assert.equal(settingsCheck.swDisplay, 'flex', 'Active switch label must use flex centering');
  assert.equal(settingsCheck.pipShadow, 'none', 'Active stepper pip must not glow');
  assert.notEqual(settingsCheck.apiOpenText, 'Выше');
  assert.equal(settingsCheck.hHead, 'none', 'Sidebar header should be hidden in vertical Capri settings');
  assert.equal(settingsCheck.radioCount, 0, 'Capri settings must use steppers instead of stacked radios');
  assert.ok(settingsCheck.navLabels.every((n) => !n.clipped), `Nav label clipped: ${JSON.stringify(settingsCheck.navLabels)}`);
  await saveShot(mfWin, 'app-settings');
  const switchDebug = await mfWin.webContents.executeJavaScript(`(() => {
    document.querySelector('#tabs button.tab[data-page="settings"]')?.click();
    const sel = document.querySelector('#m-look select');
    const opts = sel ? [...sel.options].map((o) => o.value) : [];
    if (sel) {
      sel.value = 'nightcity';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return {
      hasSel: Boolean(sel),
      opts,
      selVal: sel?.value || null,
      lookHtmlLen: (document.getElementById('m-look')?.innerHTML || '').length,
    };
  })()`);
  await new Promise((r) => setTimeout(r, 400));

  const nightInfo = await mfWin.webContents.executeJavaScript(`(() => ({
    theme: document.documentElement.dataset.theme,
    stageDisplay: getComputedStyle(document.getElementById('capri-home-stage')).display,
    crownDisplay: getComputedStyle(document.querySelector('.capri-crown__logo')).display,
    offsetDisplay: getComputedStyle(document.querySelector('.capri-window-offset')).display,
  }))()`);
  assert.equal(nightInfo.theme, 'nightcity', `switchDebug=${JSON.stringify(switchDebug)} errors=${JSON.stringify(pageErrors)}`);
  assert.equal(nightInfo.stageDisplay, 'none');
  assert.equal(nightInfo.crownDisplay, 'none');
  assert.equal(nightInfo.offsetDisplay, 'block');

  // Switch back to Capri and test 720px narrow width
  await mfWin.webContents.executeJavaScript(`(() => {
    const sel = document.querySelector('#m-look select');
    if (sel) {
      sel.value = 'capri';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.querySelector('#tabs button.tab[data-page="main"]')?.click();
  })()`);
  mfWin.setSize(720, 850);
  await new Promise((r) => setTimeout(r, 300));
  const narrowInfo = await mfWin.webContents.executeJavaScript(`(() => ({
    theme: document.documentElement.dataset.theme,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }))()`);
  assert.equal(narrowInfo.theme, 'capri');
  assert.ok(narrowInfo.scrollW <= narrowInfo.innerW + 1, `Narrow Capri overflow ${narrowInfo.scrollW} > ${narrowInfo.innerW}`);
  mfWin.destroy();

  // 2. Check all secondary windows & overlays load cleanly in Capri
  const checks = [
    ['explorer.html', 'explorer-preload.js'],
    ['browser.html', 'browser-window-preload.js'],
    ['mini-player.html', 'mini-player-preload.js'],
    ['textfix.html', 'textfix-preload.js'],
    ['preview.html', 'preview-preload.js'],
    ['downloads.html', 'dl-preload.js'],
    ['wheel.html', 'wheel-preload.js'],
    ['crop.html', 'crop-preload.js'],
  ];

  for (const [htmlFile, preloadFile] of checks) {
    const transparent = ['explorer.html', 'browser.html', 'mini-player.html', 'textfix.html', 'downloads.html', 'wheel.html'].includes(htmlFile);
    const size = htmlFile === 'mini-player.html' ? { width: 520, height: 340 }
      : htmlFile === 'wheel.html' ? { width: 480, height: 480 }
        : { width: 1080, height: 700 };
    const w = createWindow(preloadFile, size, transparent);
    await w.loadFile(path.join(rendererDir, htmlFile));
    if (htmlFile === 'wheel.html') {
      w.webContents.send('wheel:open', { lang: 'ru', motion: 'full', volume: 0, theme: 'capri' });
      w.webContents.send('wheel:preview');
    }
    if (htmlFile === 'mini-player.html') {
      w.webContents.send('mini-player:state', { title: 'Chromashard Overdrive', artist: 'Trigger Construct', station: 'CAPRICORN FM', playing: true, duration: 214, position: 90, volume: 0.72 });
    }
    if (htmlFile === 'browser.html' && shotsDir) {
      await new Promise((r) => setTimeout(r, 200));
      await w.webContents.executeJavaScript(`document.querySelector('.browser-frame')?.classList.add('top-open', 'side-open')`);
    }
    if (htmlFile === 'crop.html') {
      w.webContents.send('crop:theme', 'capri');
    }
    if (htmlFile === 'textfix.html') {
      w.webContents.send('tf:open', { motion: 'full', theme: 'capri' });
    }
    await new Promise((r) => setTimeout(r, shotsDir ? 600 : 250));
    const res = await w.webContents.executeJavaScript(`(() => ({
      theme: document.documentElement.dataset.theme,
      bodyBg: getComputedStyle(document.body).backgroundColor,
    }))()`);
    assert.equal(res.theme, 'capri', `${htmlFile} should use capri theme`);
    if (htmlFile === 'wheel.html') {
      const polyDisplay = await w.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.w-core-poly')).display`);
      assert.equal(polyDisplay, 'block', 'wheel .w-core-poly should be visible in capri');
    }
    await saveShot(w, `app-${htmlFile.replace('.html', '')}`);
    w.destroy();
  }

  // 3. Check Desktop Overlay panel (index.html) dark Capri styling (never white/yellow!)
  const ovWin = createWindow('preload.js', { width: 520, height: 420 }, true);
  await ovWin.loadFile(path.join(rendererDir, 'index.html'));
  await new Promise((r) => setTimeout(r, 450));
  const ovCheck = await ovWin.webContents.executeJavaScript(`(() => {
    const panel = document.getElementById('panel');
    panel.hidden = false;
    panel.dataset.kind = 'info';
    panel.style.position = 'relative';
    panel.style.left = '16px';
    panel.style.top = '16px';
    panel.querySelector('.panel__who').textContent = 'CAPRI';
    panel.querySelector('.panel__tag').textContent = 'ДЕСКТОП';
    panel.querySelector('.panel__state').textContent = 'СИНХР';
    panel.querySelector('.panel__line').textContent = 'Сигнал ровный. Могу открыть браузер или поставить таймер.';
    const q = panel.querySelector('.panel__quote');
    q.hidden = false;
    q.textContent = '› «Поставь таймер на 5 минут»';
    const acts = panel.querySelector('.panel__actions');
    acts.hidden = false;
    acts.innerHTML = '<button type="button" class="panel__action is-primary">ПОДКЛЮЧИТЬ</button><button type="button" class="panel__action">ПОЗЖЕ</button>';
    const ticker = document.getElementById('ticker');
    ticker.hidden = false;
    ticker.style.position = 'relative';
    ticker.style.left = '16px';
    ticker.style.top = '28px';
    ticker.querySelector('.ticker__verb').textContent = 'СЛЕДИТ';
    ticker.querySelector('.ticker__target').textContent = 'Capri · Рабочий стол';
    const plate = panel.querySelector('.panel__plate');
    return {
      theme: document.documentElement.dataset.theme,
      plateBg: getComputedStyle(plate).backgroundColor,
      lineColor: getComputedStyle(panel.querySelector('.panel__line')).color,
      stateBg: getComputedStyle(panel.querySelector('.panel__state')).backgroundColor,
      frameFilter: getComputedStyle(panel.querySelector('.panel__frame')).filter,
    };
  })()`);
  assert.equal(ovCheck.theme, 'capri');
  assert.equal(ovCheck.plateBg, 'rgb(14, 9, 22)', `Overlay plate must be #0E0916, got ${ovCheck.plateBg}`);
  assert.equal(ovCheck.lineColor, 'rgb(248, 238, 243)', `Overlay line must be #F8EEF3, got ${ovCheck.lineColor}`);
  assert.equal(ovCheck.stateBg, 'rgb(38, 255, 122)', `Overlay state pill must be #26FF7A, got ${ovCheck.stateBg}`);
  await new Promise((r) => setTimeout(r, 150));
  await saveShot(ovWin, 'app-overlay-panel');
  ovWin.destroy();

  assert.deepEqual(pageErrors, [], `Renderer errors detected: ${pageErrors.join('\n')}`);
  console.log('ALL CAPRI THEME SMOKE CHECKS PASSED');
  app.exit(0);
}

run().catch((err) => {
  console.error(err);
  app.exit(1);
});
