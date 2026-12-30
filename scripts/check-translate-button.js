'use strict';
const { app, BrowserWindow, protocol, ipcMain, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'capri-translate-check-')));
protocol.registerSchemesAsPrivileged([{scheme:'capri',privileges:{standard:true,secure:true}}]);
app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '..', 'src/renderer');
  protocol.handle('capri', request => {
    const file = path.resolve(__dirname, '..', '.' + new URL(request.url).pathname);
    if (!file.startsWith(root + path.sep)) return new Response('',{status:403});
    return net.fetch(pathToFileURL(file).href);
  });
  const service = require('node:http').createServer((req,res)=>{
    res.setHeader('content-type','text/html');
    res.end('<title>Capri selection test</title><p style="font:30px monospace">Translate me please</p>');
  });
  await new Promise(resolve=>service.listen(0,'127.0.0.1',resolve));
  const browser = require('../src/main/browser-window');
  const page = require('../src/main/browser');
  const translator = require('../src/main/selection-translate');
  const keys = require('../src/main/win-key-state');
  const foreground = () => keys.foregroundWindow();
  const config = require('../src/main/config');
  config.save({motion:'reduced', muted:true, browserOnlySearch:true});
  const main = new BrowserWindow({show:false});
  browser.register({mainOwner:()=>main});
  let received = '', signals = 0;
  ipcMain.on('browser:selection',()=>signals++);
  const handle = () => Number(browser.owner().getNativeWindowHandle().readBigUInt64LE());
  translator.init({
    enabled:()=>true, foreground, isOwnWindow:id=>id!==handle(), isBrowserWindow:id=>id===handle(),
    browserSelection:()=>page.readSelection(), selectionBounds:async()=>null,
    translate:async source=>{received=source.selectedText;return {ok:true};},
  });
  await browser.navigate('http://127.0.0.1:'+service.address().port+'/',{reuse:true});
  const win=browser.owner();
  win.show();win.focus();
  await wait(600);
  const wc=win.contentView.children.flatMap(v=>[v,...v.children]).find(v=>v.webContents?.getURL().startsWith('http:'))?.webContents;
  assert.ok(wc);
  wc.focus();
  const pointer=(type,x)=>wc.sendInputEvent({type,x,y:43,button:'left',clickCount:1,modifiers:type==='mouseMove'?['leftButtonDown']:[]});
  pointer('mouseDown',9);
  await wait(60);
  pointer('mouseMove',212);
  await wait(60);
  pointer('mouseUp',212);
  await wait(800);
  const panel=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('selection-translate.html'));
  assert.ok(signals > 0);
  assert.ok(panel?.isVisible(),'No translation button');
  translator.foregroundChanged(-1);
  assert.ok(panel.isVisible(), 'A stale Windows event hid the button');
  const r = panel.getBounds(), b = win.getBounds();
  assert.ok(r.x>=b.x && r.x<b.x+b.width && r.y>=b.y && r.y<b.y+b.height);
  await panel.webContents.executeJavaScript('document.querySelector("#translate").click()');
  await wait(100);
  assert.match(received,/Translate/);
  assert.equal(panel.isVisible(),false);
  wc.sendInputEvent({type:'keyDown',keyCode:'A',modifiers:['control']});
  wc.sendInputEvent({type:'keyUp',keyCode:'A',modifiers:['control']});
  await wait(450);
  assert.ok(panel.isVisible(), 'Ctrl+A did not show the button');
  await wc.loadURL('about:blank');
  await wait(250);
  assert.equal(panel.isVisible(),false, 'Navigation must hide stale selection');
  console.log('Translation button PASS');
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
