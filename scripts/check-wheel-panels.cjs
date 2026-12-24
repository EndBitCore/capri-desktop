'use strict';
const { app, BrowserWindow, protocol, net } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');
const wheel = require('../src/main/wheel');

protocol.registerSchemesAsPrivileged([{ scheme: 'capri', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, description) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await pause(30);
  }
  throw new Error('Timed out: ' + description);
}

app.whenReady().then(async () => {
  const project = path.resolve(__dirname, '..');
  protocol.handle('capri', request => net.fetch(pathToFileURL(path.join(project, decodeURIComponent(new URL(request.url).pathname))).href));
  let ran = '';
  let motion = 'reduced';
  wheel.init({ lang: () => 'ru', theme: () => 'capri', motion: () => motion, run: id => { ran = id; } });
  wheel.open({ x: 400, y: 350 });
  const win = BrowserWindow.getAllWindows()[0];
  const wc = win.webContents;
  const js = code => wc.executeJavaScript(code);
  await until(() => win.isVisible(), 'wheel opens');
  const sector = async id => {
    await js(`document.querySelector('.sector[data-id="${id}"] path').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    await until(() => js("Boolean(document.querySelector('.sub-fan [data-key]'))"), 'command panel opens');
  };
  const key = async keyCode => {
    wc.sendInputEvent({ type: 'keyDown', keyCode });
    if (keyCode === 'Return') wc.sendInputEvent({ type: 'char', keyCode: '\r' });
    wc.sendInputEvent({ type: 'keyUp', keyCode });
    await pause(70);
  };
  const center = selector => js(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2)};
  })()`);
  const touch = async selector => {
    const point = await center(selector);
    assert(point.x >= 0 && point.y >= 0, 'touch target is on screen');
    await wc.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await wc.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pause(100);
  };
  await sector('translator');
  assert.equal(await js("document.documentElement.dataset.motion"), 'reduced');
  const grid = await js(`(() => {
    const buttons = [...document.querySelectorAll('.sub-fan .sub-blade')];
    const rects = buttons.map(b => {const r=b.getBoundingClientRect(); return {x:Math.round(r.x),y:Math.round(r.y)};});
    return { count: buttons.length, rects, keys: buttons.map(b=>b.dataset.key) };
  })()`);
  assert.equal(grid.count, 8);
  assert(grid.rects[3].x > grid.rects[0].x && grid.rects[4].x > grid.rects[7].x, 'command column follows an arc');
  assert.equal(new Set(grid.rects.map(r => r.y)).size, 8, 'all eight commands have their own row');
  assert.equal(await js(`(() => {
    const list = document.querySelector('.fan-list');
    return list.scrollHeight <= list.clientHeight && list.scrollWidth <= list.clientWidth;
  })()`), true, 'the command list does not scroll');
  await js("document.querySelector('[data-key=translate]').focus()");
  assert.equal(await js("Boolean(document.querySelector('.lang-fan.open'))"), false, 'focus alone does not open languages');
  wc.debugger.attach('1.3');
  try {
    await wc.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true });
    await touch('.sub-fan [data-key=translate]');
    assert.equal(await js("Boolean(document.querySelector('.lang-fan.open'))"), true, 'tap opens languages');
    assert.equal(await js("Boolean(document.querySelector('.sub-fan')?.getClientRects().length && getComputedStyle(document.querySelector('.sub-fan')).display !== 'none')"), true, 'commands remain visible alongside languages');
    assert.equal(await js("document.querySelectorAll('.lang-fan.open .lang-chip').length"), 7);
    await touch('.lang-fan [data-key="text:translate:de"]');
    await until(() => !win.isVisible(), 'language action closes wheel');
    assert.equal(ran, 'text:translate:de');
  } finally {
    wc.debugger.detach();
  }
  ran = '';
  wheel.open({ x: 400, y: 350 });
  await until(() => win.isVisible(), 'wheel reopens');
  await sector('translator');
  await js("document.querySelector('.sub-fan .sub-blade').focus()");
  const focused = () => js("document.activeElement?.dataset.key || ''");
  const initial = await focused();
  await key('Right');
  assert.notEqual(await focused(), initial, 'right arrow moves to next row');
  await key('Left');
  assert.equal(await focused(), initial, 'left arrow returns');
  await key('Down');
  assert.notEqual(await focused(), initial, 'down arrow moves to next row');
  await key('Up');
  assert.equal(await focused(), initial, 'up arrow returns');
  await js("document.querySelector('.sub-fan [data-key=translate]').focus()");
  await key('Return');
  assert.equal(await js("Boolean(document.querySelector('.lang-fan.open'))"), true, 'Enter opens languages');
  await key('Escape');
  assert.equal(await js("Boolean(document.querySelector('.lang-fan.open'))"), false, 'Escape returns to commands');
  assert.equal(await focused(), 'translate', 'focus returns to Translate');
  await key('Return');
  await until(() => js("Boolean(document.querySelector('.lang-fan.open'))"), 'languages reopen');
  await key('Escape');
  assert.equal(await focused(), 'translate', 'Escape returns focus to Translate');
  assert.equal(await js("Boolean(document.querySelector('.lang-fan.open'))"), false);
  const animated = await js(`document.getAnimations().filter(a => {
    const target = a.effect?.target;
    return target?.closest?.('.sub-fan, .lang-fan') && a.playState === 'running';
  }).length`);
  assert.equal(animated, 0, 'reduced motion leaves no running panel animations');
  await key('Return');
  await until(() => js("Boolean(document.querySelector('.lang-fan.open'))"), 'languages reopen for keyboard selection');
  await js("document.querySelector('.lang-fan [data-key=\"text:translate:fr\"]').focus()");
  await key('Return');
  await until(() => !win.isVisible(), 'keyboard action closes wheel');
  assert.equal(ran, 'text:translate:fr');
  motion = 'full';
  wheel.open({ x: 400, y: 350 });
  await until(() => win.isVisible(), 'wheel reopens with full motion');
  await sector('translator');
  await pause(400);
  const translate = await center('.sub-fan [data-key=translate]');
  wc.sendInputEvent({ type: 'mouseMove', x: translate.x, y: translate.y });
  await until(() => js("Boolean(document.querySelector('.lang-fan.open'))"), 'hover opens languages');
  await pause(400);
  if (process.env.CAPRI_WHEEL_SCREENSHOT) {
    const clip = await js(`(() => {
      document.activeElement?.blur();
      const [disc, fan] = ['#disc', '#fan'].map(selector => document.querySelector(selector).getBoundingClientRect());
      const x = Math.max(0, Math.floor(Math.min(disc.left, fan.left) - 16));
      const y = Math.max(0, Math.floor(Math.min(disc.top, fan.top) - 16));
      const right = Math.min(innerWidth, Math.ceil(Math.max(disc.right, fan.right) + 16));
      const bottom = Math.min(innerHeight, Math.ceil(Math.max(disc.bottom, fan.bottom) + 16));
      return { x, y, width: right - x, height: bottom - y };
    })()`);
    require('node:fs').writeFileSync(process.env.CAPRI_WHEEL_SCREENSHOT, (await wc.capturePage(clip)).toPNG());
  }
  wc.debugger.attach('1.3');
  try {
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 800, height: 500, deviceScaleFactor: 1, mobile: false
    });
    wheel.hide();
    wheel.open({ x: 400, y: 350 });
    await until(() => win.isVisible(), 'wheel reopens at narrow viewport');
    await sector('translator');
    await js("document.querySelector('[data-key=translate]').click()");
    await until(() => js("Boolean(document.querySelector('.lang-fan.open'))"), 'languages open at narrow viewport');
    await pause(400);
    const fits = await js(`(() => {
      return ['.sub-fan', '.lang-fan.open'].every(selector => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      });
    })()`);
    assert.equal(fits, true, 'both panels fit a narrow viewport');
  } finally {
    await wc.debugger.sendCommand('Emulation.clearDeviceMetricsOverride');
    wc.debugger.detach();
  }
  win.destroy();
  app.quit();
  console.log('Wheel panels passed: touch, keyboard list, language navigation, dispatch and reduced motion.');
}).catch(error => { console.error(error); app.exit(1); });
