'use strict';
const { app, BrowserWindow, dialog, protocol, net } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');
const wheel = require('../src/main/wheel');
protocol.registerSchemesAsPrivileged([{ scheme: 'capri', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.whenReady().then(async () => {
  const project = path.resolve(__dirname, '..');
  protocol.handle('capri', request => net.fetch(pathToFileURL(path.join(project, decodeURIComponent(new URL(request.url).pathname))).href));
  let ran = '';
  let picker;
  dialog.showOpenDialog = async (_panel, options) => {
    picker = options;
    return { canceled: true, filePaths: [] };
  };
  let theme = 'capri';
  wheel.init({ lang: () => 'ru', theme: () => theme, motion: () => 'auto', run: id => { ran = id; } });
  wheel.open();
  const win = BrowserWindow.getAllWindows()[0];
  for (let i = 0; i < 30 && !win.isVisible(); i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(win.isVisible(), true);
  assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('.sector').length"), 7);
  assert.equal(await win.webContents.executeJavaScript("document.querySelector('.w-core-poly').points.numberOfItems"), 7);
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('wheel-mode').textContent"), 'ФАЙЛЫ ⇄ ДЕЙСТВИЯ');
  assert.equal(await win.webContents.executeJavaScript("getComputedStyle(document.getElementById('stage')).backgroundColor"), 'rgba(0, 0, 0, 0)');
  assert.equal(await win.webContents.executeJavaScript("[...document.querySelectorAll('.sector path')].every(path => !path.getAttribute('d').includes(' A'))"), true);
  assert.equal(await win.webContents.executeJavaScript("getComputedStyle(document.querySelector('.w-core-poly')).stroke"), 'rgb(38, 255, 122)');
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal(await win.webContents.executeJavaScript(`(() => {
    return [...document.querySelectorAll('.sector')].every(sector => {
      const path = sector.querySelector('path');
      return [...sector.querySelectorAll('tspan, text.sub')].every(text => {
        const b = text.getBBox();
        return [b.x - 4, b.x + b.width + 4].every(x => [b.y - 4, b.y + b.height + 4].every(y => path.isPointInFill(new DOMPoint(x, y))));
      });
    });
  })()`), true, 'all labels fit inside their sector with a margin');
  assert.equal(await win.webContents.executeJavaScript(`(() => {
    const sector = document.querySelector('.sector');
    sector.querySelector('path').dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    return sector.classList.contains('hot') && document.getElementById('hint').textContent === sector.dataset.label;
  })()`), true);
  await new Promise(resolve => setTimeout(resolve, 175));
  require('node:fs').writeFileSync(path.join(require('node:os').tmpdir(), 'capri-quick-wheel.png'), (await win.webContents.capturePage()).toPNG());
  assert.equal(await win.webContents.executeJavaScript(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    return [...document.querySelectorAll('.sector')].map(sector => sector.dataset.id).join(',');
  })()`), 'png,webp,jpg,pdf,avif,zip');
  assert.equal(await win.webContents.executeJavaScript("document.querySelector('.w-core-poly').points.numberOfItems"), 6);
  win.emit('blur');
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(win.isVisible(), true, 'conversion mode survives delayed blur after mouse clicks or a file dialog');
  await win.webContents.executeJavaScript("document.getElementById('wheel').dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }))");
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(win.isVisible(), true, 'conversion mode stays open when clicking between sectors');
  await win.webContents.executeJavaScript(`(() => {
    const wheel = document.getElementById('wheel');
    wheel.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    wheel.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 2 }));
  })()`);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(win.isVisible(), true);
  assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('.mode-badge').length"), 0);
  await win.webContents.executeJavaScript("document.querySelector('.sector[data-id=png] path').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  for (let i = 0; i < 30 && !picker; i++) await new Promise(resolve => setTimeout(resolve, 30));
  assert(picker.properties.includes('multiSelections'));
  assert(picker.filters[0].extensions.includes('jpg'));
  for (let i = 0; i < 30 && await win.webContents.executeJavaScript("document.getElementById('wheel-mode').disabled"); i++) {
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  await win.webContents.executeJavaScript("document.getElementById('wheel-mode').click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }))");
  for (let i = 0; i < 30 && win.isVisible(); i++) await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(ran, 'files');
  assert.equal(win.isVisible(), false);

  theme = 'nightcity';
  wheel.open();
  assert.equal(await win.webContents.executeJavaScript("wheel.run('settings')"), true);
  assert.equal(ran, 'settings');
  assert.equal(win.isVisible(), false);
  wheel.open();
  assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('.sector').length"), 7);
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('wheel-mode').textContent"), 'ФАЙЛЫ ⇄ ДЕЙСТВИЯ');
  assert.equal(await win.webContents.executeJavaScript("wheel.run('backpack')"), true);
  assert.equal(ran, 'backpack');
  assert.equal(win.isVisible(), false);
  win.destroy(); app.quit();
  console.log('Quick wheel passed: transparent shards, both modes, conversion picker and action dispatch.');
}).catch(error => { console.error(error); app.exit(1); });
