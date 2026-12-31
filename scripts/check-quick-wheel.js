'use strict';
const { app, BrowserWindow, dialog, protocol, net } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');
const wheel = require('../src/main/wheel');
app.on('window-all-closed', () => {});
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
  let stall = false;
  let automaticLayout = false;
  wheel.init({ lang: () => 'ru', theme: () => theme, motion: () => 'auto', automaticLayout: () => automaticLayout,
    run: id => { ran = id; if (id === 'auto-layout') automaticLayout = !automaticLayout; },
    captureSelection: () => stall ? new Promise(()=>{}) : null });
  wheel.open({x:400,y:350});
  const win = BrowserWindow.getAllWindows()[0];
  const reopen = async () => {
    await win.webContents.executeJavaScript(`(() => {
      if (!window.waitForWheelOpen) wheel.onOpen(() => window.finishWheelOpen?.());
      window.waitForWheelOpen = new Promise(resolve => { window.finishWheelOpen = resolve; });
    })()`);
    wheel.open();
    await win.webContents.executeJavaScript('window.waitForWheelOpen');
  };
  for (let i = 0; i < 30 && !win.isVisible(); i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(win.isVisible(), true);
  assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('.sector').length"), 6);
  assert.equal(await win.webContents.executeJavaScript("document.querySelector('.w-core-poly').points.numberOfItems"), 6);
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('wheel-mode').textContent"), 'ФАЙЛЫ ⇄ ДЕЙСТВИЯ');
  assert.equal(await win.webContents.executeJavaScript("getComputedStyle(document.getElementById('stage')).backgroundColor"), 'rgba(0, 0, 0, 0)');
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.ok(await win.webContents.executeJavaScript(`(() => {
    const sector = document.querySelector('[data-id="auto-layout"]');
    if (!sector) return false;
    const shape = sector.querySelector('.petal-shape');
    if (!shape?.isPointInFill) return false;
    return sector.getAttribute('aria-pressed') === 'false' &&
      [...sector.querySelectorAll('text')].every(line => {
        const box = line.getBBox();
        return [box.x,box.x+box.width].every(x => [box.y,box.y+box.height].every(y =>
          shape.isPointInFill(new DOMPoint(x,y))));
      });
  })()`));
  assert.deepEqual(await win.webContents.executeJavaScript(`(() => {
    const move = (x,y) => {
      document.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y}));
      return document.querySelector('.hot')?.dataset.id || '';
    };
    const r=document.querySelector('#disc').getBoundingClientRect();
    const x=r.left+r.width/2,y=r.top+r.height/2;
    const center=move(x,y), far=move(x+1200,y);
    const translate=document.querySelector('[data-key=translate]');
    translate.focus();
    const openedOnFocus=Boolean(document.querySelector('.lang-fan.open'));
    translate.click();
    const languages=document.querySelectorAll('.lang-fan.open button').length;
    const buttons=[...document.querySelectorAll('.sub-blade')];
    const referenceLayout = !openedOnFocus && buttons.length === 9 && buttons.every((button,index) => button.querySelector('.blade-idx').textContent === String(index+1).padStart(2,'0'))
      && getComputedStyle(buttons[0].parentElement).flexDirection === 'column'
      && getComputedStyle(document.getElementById('fan')).backgroundColor === 'rgba(0, 0, 0, 0)'
      && !document.querySelector('.lang-chip.selected') && !document.querySelector('.petal-arrow, .petal-outer-notch') && document.querySelectorAll('.sub-blade .blade-icon svg').length === 6
      && [...document.querySelectorAll('.lang-code-box')].map(box => box.textContent).join(',') === 'EN,RU,DE,FR,ES,ZH,JA'
      && parseInt(document.querySelector('[data-key="text:translate:en"]').style.getPropertyValue('--lx')) < parseInt(document.querySelector('[data-key="text:translate:fr"]').style.getPropertyValue('--lx'));
    const gaze=move(x-130,y+225);
    const mirrored = [...document.querySelectorAll('.sub-blade')].every(button => button.firstElementChild.querySelector('.blade-arrow')?.textContent === '←' && button.lastElementChild.classList.contains('blade-icon'));
    return [center,far,languages,gaze,document.querySelectorAll('.sub-blade').length,document.querySelectorAll('.petal-title').length,referenceLayout,mirrored];
  })()`),['','translator',7,'snip',2,6,true,true]);
  if (process.argv.includes('--area-translation')) {
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.sector[data-id="snip"] path').dispatchEvent(new MouseEvent('click',{bubbles:true}));
      document.querySelector('[data-key="snip-translate"]').click();
    })()`);
    for (let i=0;i<30 && win.isVisible();i++) await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(ran,'snip-translate');
    assert.equal(win.isVisible(),false);
    win.destroy(); app.quit();
    console.log('Wheel area translation passed.');
    return;
  }
  await new Promise(resolve => setTimeout(resolve, 175));
  require('node:fs').writeFileSync(path.join(require('node:os').tmpdir(), 'capri-quick-wheel.png'), (await win.webContents.capturePage({x:0,y:100,width:1020,height:580})).toPNG());
  await win.webContents.executeJavaScript(`(() => {
    const r=document.querySelector('#disc').getBoundingClientRect();
    document.dispatchEvent(new PointerEvent('pointermove',{clientX:r.left+r.width*1.05,clientY:r.top+r.height/2}));
    document.querySelector('[data-key=translate]').click();
  })()`);
  await new Promise(resolve => setTimeout(resolve, 450));
  require('node:fs').writeFileSync(path.join(require('node:os').tmpdir(), 'capri-quick-wheel-translator.png'), (await win.webContents.capturePage({x:0,y:0,width:1100,height:700})).toPNG());
  assert.equal(await win.webContents.executeJavaScript(`(() => {
    document.getElementById('wheel-mode').click();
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
  assert.equal(ran, 'browser');
  assert.equal(win.isVisible(), false);

  theme = 'nightcity';
  await reopen();
  assert.equal(await win.webContents.executeJavaScript("document.documentElement.dataset.theme"), 'nightcity');
  assert.equal(await win.webContents.executeJavaScript("wheel.run('settings')"), true);
  assert.equal(ran, 'settings');
  assert.equal(win.isVisible(), false);
  await reopen();
  assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('.sector').length"), 6);
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('wheel-mode').textContent"), 'ФАЙЛЫ ⇄ ДЕЙСТВИЯ');
  assert.equal(await win.webContents.executeJavaScript("wheel.run('backpack')"), true);
  assert.equal(ran, 'backpack');
  assert.equal(win.isVisible(), false);
  await reopen();
  await win.webContents.executeJavaScript("document.querySelector('.sector[data-id=\"auto-layout\"] path').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  for (let i=0;i<30 && win.isVisible();i++) await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(ran,'auto-layout');
  assert.equal(win.isVisible(),false);
  assert.equal(automaticLayout,true);
  for (const [sector, key, expected] of [['translator','text:layout','text:layout'],['snip','region','snip'],['snip','snip-translate','snip-translate'],['translator','text:translate:de','text:translate:de']]) {
    await reopen();
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.sector[data-id="${sector}"] path').dispatchEvent(new MouseEvent('click',{bubbles:true}));
      if ('${sector}'==='translator') document.querySelector('[data-key="translate"]').click();
      document.querySelector('[data-key="${key}"]').click();
    })()`);
    for (let i=0;i<30 && win.isVisible();i++) await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(ran,expected);
    assert.equal(win.isVisible(),false);
  }
  await reopen();
  await win.webContents.executeJavaScript("document.querySelector('.w-core-poly').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  for (let i=0;i<30 && win.isVisible();i++) await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(win.isVisible(),false,'clicking the center closes the wheel after the shared animation');
  stall = true;
  wheel.open({x:400,y:350});
  for (let i=0;i<30 && !win.isVisible();i++) await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(win.isVisible(),'a stalled selection probe must not block opening');
  await win.webContents.executeJavaScript("document.getElementById('stage').classList.remove('on')");
  wheel.open();
  for (let i=0;i<30 && !win.isDestroyed();i++) await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(win.isDestroyed(),'recover when the renderer ignores close');
  stall = false;
  wheel.open({x:400,y:350});
  const replacement = BrowserWindow.getAllWindows()[0];
  for (let i=0;i<30 && !replacement.isVisible();i++) await new Promise(resolve=>setTimeout(resolve,100));
  assert.ok(replacement.isVisible(),'open a healthy window after recovery');
  assert.equal(await replacement.webContents.executeJavaScript("document.querySelectorAll('.sector').length"),6);
  replacement.destroy();
  app.quit();
  console.log('Quick wheel passed: transparent shards, both modes, conversion picker and action dispatch.');
}).catch(error => { console.error(error); app.exit(1); });
