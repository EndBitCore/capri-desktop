'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 900, height: 590, show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadFile(path.resolve(__dirname, '../src/renderer/textfix.html'));
  const url = pathToFileURL(path.resolve(__dirname, '../src/renderer/js/textfix-window.mjs')).href;
  const result = await win.webContents.executeJavaScript(`(async () => {
    const effects = await import(${JSON.stringify(url)});
    const {setMotion} = await import('./js/cpfx.js'); setMotion('full');
    const frame = document.querySelector('.translator-wrap');
    document.body.classList.add('desktop');
    effects.translatorArrival(frame);
    const staged = frame.querySelector('.panes-grid').getAnimations().length > 0;
    const selection = getComputedStyle(document.querySelector('textarea'), '::selection');
    const selectionColor = selection.backgroundColor;
    const chromeSelect = getComputedStyle(document.querySelector('.capri-topbar')).userSelect;
    const textSelect = getComputedStyle(document.querySelector('textarea')).userSelect;
    const arrival = frame.classList.contains('window-arriving') && !!frame.querySelector('.window-arrival-silhouette');
    await new Promise(r => setTimeout(r, 840));
    const cleaned = !frame.querySelector('.window-arrival-silhouette') && !frame.classList.contains('window-arriving');
    const fits = document.documentElement.scrollHeight === innerHeight && frame.clientHeight === innerHeight;
    const shaped = getComputedStyle(frame).clipPath.startsWith('polygon(');
    const font = getComputedStyle(document.querySelector('textarea')).fontFamily;
    let closed = 0;
    effects.translatorExit(frame, () => closed++);
    const invisible = getComputedStyle(frame).visibility === 'hidden';
    const hidden = frame.classList.contains('cp-pre');
    effects.translatorArrival(frame)();
    setMotion('reduced');
    await new Promise(resolve => requestAnimationFrame(resolve));
    const beforeReduced = frame.querySelector('.panes-grid').getAnimations().length;
    const stop = effects.translatorArrival(frame);
    const reduced = !frame.classList.contains('window-arriving') && frame.querySelector('.panes-grid').getAnimations().length === beforeReduced;
    stop();
    document.getAnimations().forEach(animation => animation.cancel());
    await new Promise(resolve => requestAnimationFrame(resolve));
    await import('./js/textfix.js');
    const more = document.querySelector('[data-tone="better"]');
    more?.click();
    const moreSelected = more?.nextElementSibling?.dataset.tone === 'short' && more.getAttribute('aria-selected') === 'true';
    // History needs a successful result. Layout correction runs without a model.
    document.querySelector('[data-tone="layout"]').click();
    const source = document.querySelector('#src-input');
    for (let i = 0; i < 6; i++) {
      source.value = 'Пример длинного исходного текста для карточки истории. '.repeat(8) + i;
      source.dispatchEvent(new Event('input'));
      document.querySelector('#save-hist-btn').click();
    }
    await new Promise(resolve => requestAnimationFrame(resolve));
    const list = document.querySelector('#history-list');
    const cards = [...list.querySelectorAll('.history-item')];
    const a = cards[0].getBoundingClientRect(), b = cards[1].getBoundingClientRect(), box = list.getBoundingClientRect();
    const historyFits = cards.length === 6 && a.width >= 260 && a.height >= 65 && Math.abs(a.top - b.top) < 1 && a.bottom <= box.bottom + 1 && a.left >= box.left && b.right <= box.right + 1 && list.scrollWidth <= list.clientWidth;
    return {historyFits, moreSelected, arrival, staged, selectionColor, chromeSelect, textSelect, reduced, cleaned, fits, shaped, font, closed, hidden, invisible, reopened: !frame.classList.contains('cp-pre')};
  })()`);

  assert.equal(result.arrival, true);
  assert.equal(result.historyFits, true);
  assert.equal(result.moreSelected, true);
  assert.equal(result.staged, true);
  assert.equal(result.selectionColor, 'rgb(245, 22, 87)');
  assert.equal(result.chromeSelect, 'none');
  assert.equal(result.textSelect, 'text');
  assert.equal(result.reduced, true);
  assert.equal(result.cleaned, true);
  assert.equal(result.fits, true);
  assert.equal(result.shaped, true);
  assert.match(result.font, /Bahnschrift/);
  assert.equal(result.closed, 1);
  assert.equal(result.hidden, true);
  assert.equal(result.invisible, true);
  assert.equal(result.reopened, true);
  win.destroy();
  console.log('Translator arrival, selection, populated history layout, instant exit and reopen passed.');
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });





