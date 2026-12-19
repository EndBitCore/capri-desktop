'use strict';
// Offline integration check. Run in Electron, always using a separate profile.
const {app, BrowserWindow, ipcMain, session} = require('electron');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const {setTimeout: wait} = require('node:timers/promises');
const profile = require('node:fs').mkdtempSync(join(require('node:os').tmpdir(),'capri-session-'));
app.setPath('userData',profile);
app.setPath('sessionData',profile);
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  let win;
  const loads=[];
  session.fromPartition('persist:capri-browser').protocol.handle('https',req=>{
    loads.push(req.url);
    return new Response('<title>Offline tab</title><p>'+new URL(req.url).hostname+'</p>',{headers:{'content-type':'text/html'}});
  });
  const browser=require('../src/main/browser');
  browser.register({owner:()=>win,restore:()=>{},controlOwner:()=>null});
  ipcMain.handle('browser:settings',()=>({theme:'capri',motion:'full',muted:true}));
  ipcMain.handle('browser:prepare-exit',()=>true);
  const evaluate=code=>win.webContents.executeJavaScript(code);
  const open=async query=>{
    win=new BrowserWindow({width:980,height:650,show:false,webPreferences:{
      preload:join(__dirname,'../src/browser-window-preload.js'),backgroundThrottling:false,contextIsolation:true,sandbox:true}});
    win.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message);});
    const ready=new Promise(resolve=>{
      const check=(_,action)=>{if(action==='ready'){ipcMain.off('browser:window',check);resolve();}};
      ipcMain.on('browser:window',check);
    });
    await win.loadFile(join(__dirname,'../src/renderer/browser.html'),{query});
    await ready;
    win.webContents.send('browser:visible');
    await wait(550);
  };
  const state=()=>evaluate("window.desktopBrowser.action('state')");
  await open({url:'https://one.test/'});
  await evaluate("window.desktopBrowser.action('tab-new',{url:'https://two.test/'})");
  await wait(300);
  const saved=await evaluate("JSON.parse(localStorage.getItem('capri.browser.session'))");
  assert.deepEqual(saved.urls,['https://one.test/','https://two.test/']);
  assert.equal(saved.active,1);
  const clip=()=>evaluate("getComputedStyle(document.querySelector('.frame')).clipPath");
  assert.equal(await evaluate("document.querySelectorAll('.capri-window-wipe').length"),0);
  assert.ok(await evaluate("document.getElementById('side-reveal').offsetWidth>=18"));
  await evaluate("document.getElementById('side-reveal').dispatchEvent(new MouseEvent('mouseenter'))");
  await wait(300);
  assert.ok(await evaluate("document.querySelector('.frame').classList.contains('side-open')"));
  // Simulate a throttled renderer losing visibility mid-wipe without putting
  // an interactive test window on the user's desktop.
  assert.equal(await evaluate(`(async()=>{
    const fx=await import('./js/window-effects.mjs'),frame=document.querySelector('.frame');
    Object.defineProperty(document,'hidden',{value:false,configurable:true});
    let ready=0;
    try {
      fx.windowArrival(frame,{glitch:true,sound:false,onReady:()=>ready++});
      const layer=frame.querySelector('.capri-window-wipe');
      if(!layer)throw Error('Missing opening overlay');
      layer.getAnimations()[0].pause();
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      if(layer.isConnected)throw Error('Stale opening overlay');
      return ready;
    }finally{delete document.hidden;}
  })()`),1);
  const bevel=await clip();
  assert.match(bevel,/polygon/);
  await evaluate("document.getElementById('tabs-toggle').click();document.getElementById('browser-settings-toggle').click()");
  await wait(300);
  assert.equal(await clip(),bevel);
  win.webContents.send('browser:shut');
  await wait(450);
  assert.ok(await evaluate("document.querySelector('.frame').classList.contains('cp-pre')"));
  win.destroy();
  loads.length=0;
  await open({});
  const result=await state();
  assert.deepEqual(result.tabs.map(t=>t.url),saved.urls);
  assert.equal(result.url,saved.urls[1]);
  assert.ok(!loads.includes(saved.urls[0]));
  assert.equal(win.contentView.children.length,1);
  await evaluate("window.desktopBrowser.action('tab-select',{id:"+result.tabs[0].id+"})");
  await wait(350);
  assert.equal((await state()).url,saved.urls[0]);
  win.destroy();
  console.log('Verified native tab restore, lazy page allocation, bevels and close.');
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
setTimeout(()=>{console.error('Browser check timed out');app.exit(1);},18000);
