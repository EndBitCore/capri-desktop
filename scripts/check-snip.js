'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, nativeImage, protocol, net, screen, clipboard } = require('electron');
const snip = require('../src/main/snip');

protocol.registerSchemesAsPrivileged([{ scheme: 'capri', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const project = path.resolve(__dirname, '..');
  protocol.handle('capri', request => net.fetch(pathToFileURL(path.join(project, decodeURIComponent(new URL(request.url).pathname))).href));
  const display = screen.getPrimaryDisplay();
  let action = '', size, chatted;
  let enabled = false;
  let resultWindow = false;
  let captures = 0;
  let browserSearch;
  snip.init({
    get resultWindow() { return resultWindow; },
    enabled: () => enabled,
    displayAt: () => display,
    windows: () => [{ x: 40, y: 60, w: 220, h: 150 }],
    capture: async () => {
      assert.equal(BrowserWindow.getAllWindows().some(win => win.isVisible()), false,
        'the selection window must be hidden when taking the screenshot');
      captures++;
      const { width, height } = display.bounds;
      return nativeImage.createFromBitmap(Buffer.alloc(width * height * 4, 38), { width, height });
    },
    analyze: async (image, name) => {
      action = name;
      size = image.getSize();
      if (browserSearch) return browserSearch();
      return { ok: true, text: 'Область распознана', sources: name === 'search' ? [{ title: 'Результат поиска', url: 'https://example.com', snippet: 'Краткое описание' }] : [] };
    },
    chat: async image => { chatted = image.getSize(); },
    motion: () => 'full', volume: () => 0,
  });
  await snip.open(display.bounds);
  assert.equal(BrowserWindow.getAllWindows().length, 0);
  enabled = true;
  if (process.argv.includes('--browser-handoff')) {
    for (const fail of [true, false]) {
      await snip.open(display.bounds);
      const overlay = BrowserWindow.getAllWindows()[0];
      let finish;
      browserSearch = () => new Promise(resolve => { finish = resolve; });
      await overlay.webContents.executeJavaScript("document.querySelector('[data-snip-mode=full]').click()");
      for (let i=0; i<100 && !finish; i++) await new Promise(resolve => setTimeout(resolve, 25));
      assert.equal(action, 'search');
      assert.equal(overlay.isVisible(), false, 'overlay hidden before upload finishes');
      finish(fail ? {ok:false,error:'offline'} : {ok:true,opened:true});
      await new Promise(resolve => setTimeout(resolve, 250));
      if (fail) {
        assert.ok(overlay.isVisible(), 'failed search restores selection');
        overlay.destroy();
      } else assert.ok(overlay.isDestroyed(), 'successful handoff releases the overlay');
    }
    console.log('PASS snip browser handoff');
    app.quit();
    return;
  }
  await snip.open(display.bounds);
  const win = BrowserWindow.getAllWindows()[0];
  assert.ok(win?.isVisible());
  assert.equal(captures, 0, 'opening the live overlay must not wait for screen capture');
  assert.deepEqual(win.getBounds(), display.bounds);
  assert.equal(await win.webContents.executeJavaScript("getComputedStyle(document.body).backgroundColor"), 'rgba(0, 0, 0, 0)');
  await win.webContents.executeJavaScript(`(() => {
    const el = document.getElementById('snip-overlay');
    el.setPointerCapture = () => {}; el.releasePointerCapture = () => {};
    for (const [type,x,y] of [['pointerdown',100,100],['pointermove',400,260],['pointerup',400,260]])
      el.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:x,clientY:y}));
  })()`);
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(action, 'search');
  assert.ok(size.width >= 290 && size.height >= 150);
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('ai-output-text').textContent"), 'Область распознана');
  assert.equal(await win.webContents.executeJavaScript("document.querySelector('.ai-capri-badge') === null"), true);
  assert.match(await win.webContents.executeJavaScript("getComputedStyle(document.getElementById('ai-panel')).clipPath"), /^polygon/);
  assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('[data-snip-mode]').length"), 4);
  assert.equal(await win.webContents.executeJavaScript(`(() => {
    const frame = document.getElementById('snip-frame');
    return frame.classList.contains('is-locked') && !getComputedStyle(frame).animationIterationCount.includes('infinite');
  })()`), true);
  await win.webContents.executeJavaScript("document.getElementById('ai-copy-text').click()");
  await new Promise(resolve => setTimeout(resolve, 70));
  assert.equal(await clipboard.readText(), 'Область распознана');
  if (process.env.CAPRI_SNIP_CAPTURE) require('node:fs').writeFileSync(process.env.CAPRI_SNIP_CAPTURE, (await win.webContents.capturePage()).toPNG());
  const hiddenDuringMove = await win.webContents.executeJavaScript(`(() => {
    const el = document.getElementById('snip-overlay'), frame = document.getElementById('snip-frame');
    frame.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:2,clientX:150,clientY:150}));
    const hidden = document.getElementById('ai-panel-wrap').hidden;
    el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,button:0,pointerId:2,clientX:innerWidth+100,clientY:250}));
    el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:2,clientX:innerWidth+100,clientY:250}));
    return hidden;
  })()`);
  assert.equal(hiddenDuringMove, true);
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(size.width, 300);
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('ai-panel-wrap').hidden"), false);
  const resize = await win.webContents.executeJavaScript(`(() => {
    const el = document.getElementById('snip-overlay'), frame = document.getElementById('snip-frame');
    const handle = frame.querySelector('[data-dir=e]'), box = frame.getBoundingClientRect();
    handle.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:3,clientX:box.right,clientY:box.top+box.height/2}));
    const hidden = document.getElementById('ai-panel-wrap').hidden;
    el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,button:0,pointerId:3,clientX:box.right-50,clientY:box.top+box.height/2}));
    el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:3,clientX:box.right-50,clientY:box.top+box.height/2}));
    return { hidden, width: frame.offsetWidth };
  })()`);
  assert.equal(resize.hidden, true);
  assert.equal(resize.width, 250);
  await win.webContents.executeJavaScript("document.querySelector('[data-ai-action=search]').click()");
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(action, 'search');
  assert.equal(await win.webContents.executeJavaScript("document.querySelector('#ai-sources a').href"), 'https://example.com/');
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('ai-panel-wrap').offsetWidth"), Math.min(520, display.bounds.width - 24));
  await win.webContents.executeJavaScript(`(() => {
    document.querySelector('[data-snip-mode=window]').click();
    const el = document.getElementById('snip-overlay');
    el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:90,clientY:100}));
    if (document.getElementById('snip-window-hover').hidden) throw new Error('window not highlighted');
    document.querySelector('.snip-top-dock').dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:90,clientY:20}));
    if (!document.getElementById('snip-window-hover').hidden) throw new Error('stale window highlight over toolbar');
    el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:4,clientX:90,clientY:100}));
  })()`);
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(size.width, 220);
  assert.equal(size.height, 150);
  await win.webContents.executeJavaScript("document.getElementById('ai-to-chat').click()");
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(chatted.width, 220);
  await snip.open(display.bounds);
  const full = BrowserWindow.getAllWindows()[0];
  await full.webContents.executeJavaScript("document.querySelector('[data-snip-mode=full]').click()");
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(size.width, display.workArea.width);
  assert.equal(size.height, display.workArea.height);
  console.log('Snip passed: crop, analysis, text copy, move, resize, animation, window, full screen and chat.');
  full.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(full.isDestroyed(), false, 'closing must allow the fade to play');
  assert.equal(await full.webContents.executeJavaScript("document.getElementById('snip-overlay').classList.contains('is-leaving')"), true);
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(full.isDestroyed(), true, 'Escape must close the overlay');
  resultWindow = true;
  for (const initialMode of ['rect', 'translate']) {
    const previousCaptures = captures;
    await snip.open(display.bounds, initialMode);
    const translate = BrowserWindow.getAllWindows()[0];
    let shows = 0;
    translate.on('show', () => shows++);
    await translate.webContents.executeJavaScript(`(() => {
      const button = document.querySelector('[data-snip-mode=translate]');
      if (${initialMode === 'rect'}) button.click();
      if (!button.classList.contains('is-active')) throw Error('Translation mode is inactive');
    })()`);
    assert.equal(captures, previousCaptures);
    await translate.webContents.executeJavaScript(`(() => {
      const el = document.getElementById('snip-overlay');
      el.setPointerCapture = () => {}; el.releasePointerCapture = () => {};
      for (const [type,x,y] of [['pointerdown',100,100],['pointermove',400,260],['pointerup',400,260]])
        el.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:x,clientY:y}));
    })()`);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(captures, previousCaptures + 1);
    assert.equal(action, 'translate');
    assert.equal(shows, 1, 'show the translation once after taking the screenshot');
    await translate.webContents.executeJavaScript("document.querySelector('[data-ai-action=translate]').click()");
    assert.equal(captures, previousCaptures + 1);
    translate.destroy();
  }
  await snip.open(display.bounds);
  const result = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('snip.html'));
  await result.webContents.executeJavaScript("document.querySelector('[data-snip-mode=full]').click()");
  await new Promise(resolve => setTimeout(resolve, 1800));
  assert.equal(await result.webContents.executeJavaScript("document.body.classList.contains('snip-result-mode')"), true);
  assert.equal(result.isMovable(), true);
  assert.equal(result.isAlwaysOnTop(), false);
  assert.equal(await result.webContents.executeJavaScript("getComputedStyle(document.getElementById('snip-frame')).display"), 'none');
  const before = captures;
  await result.webContents.executeJavaScript("document.querySelector('[data-ai-action=search]').click()");
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(captures, before, 'follow-up uses the original screenshot');
  if (process.env.CAPRI_SNIP_RESULT_CAPTURE) require('node:fs').writeFileSync(process.env.CAPRI_SNIP_RESULT_CAPTURE, (await result.webContents.capturePage()).toPNG());
  await result.webContents.executeJavaScript("document.getElementById('result-close').click()");
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(result.isDestroyed(), false, 'result closing waits for its exit animation');
  await new Promise(resolve => setTimeout(resolve, 1000));
  assert.equal(result.isDestroyed(), true, 'result closes after the exit animation');
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
