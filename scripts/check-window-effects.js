'use strict';
const {app,BrowserWindow}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');app.disableHardwareAcceleration();app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-handoff-')),file=path.join(root,'fixture.html'),css=pathToFileURL(path.resolve(__dirname,'../src/renderer/styles/program-map.css')).href;await fs.writeFile(file,`<link rel="stylesheet" href="${css}"><style>body{margin:0;background:#150a12;color:#f596bc;font:20px monospace}.frame{position:relative;width:100vw;height:100vh;background:linear-gradient(45deg,#46172b,#180b13);padding:30px;box-sizing:border-box}.cp-pre{visibility:hidden}</style><div class="frame"><h1>CAPRI // SETTINGS</h1><p>Audio link online</p><section>VOICE · BROWSER · SYSTEM</section></div>`);
 const win=new BrowserWindow({width:900,height:600,show:true,webPreferences:{offscreen:true}});await win.loadFile(file);const js=code=>win.webContents.executeJavaScript(code);await js(`(async()=>{window.effects=await import(${JSON.stringify(pathToFileURL(path.resolve(__dirname,'../src/renderer/js/window-effects.mjs')).href)});window.finished=0;effects.settingsToPlayer(document.querySelector('.frame'),()=>finished++);})()`);await new Promise(r=>setTimeout(r,200));assert.equal(await js(`document.querySelectorAll('.player-transfer-packet').length`),1);await fs.writeFile(path.join(root,'handoff.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());await new Promise(r=>setTimeout(r,500));assert.equal(await js('finished'),1);assert.equal(await js(`document.querySelectorAll('.player-transfer-packet').length`),0);
 await js(`(() => {
  const frame=document.querySelector('.frame');
  const shadow=document.createElement('div');shadow.className='capri-window-offset';frame.before(shadow);
  effects.windowArrival(frame,{sound:false});
 })()`);
 assert.equal(await js(`document.querySelectorAll('.window-red-reveal').length`),1);
 assert.equal(await js(`document.querySelector('.window-red-reveal feFlood').getAttribute('flood-color')`),'#f50044');
 assert.equal(await js(`document.querySelector('.capri-window-offset').getAnimations().length`),0);
 assert.equal(await js(`document.querySelectorAll('canvas').length`),0);
 await new Promise(r=>setTimeout(r,800));
 assert.equal(await js(`document.querySelectorAll('.window-red-reveal').length`),0);
 await js(`window.changeVisibility = hidden => {
   Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));
 };void 0;`);
 const reveals=()=>js(`document.querySelectorAll('.window-red-reveal').length`);
 await js(`changeVisibility(false);window.dispatchEvent(new Event('focus'))`);
 assert.equal(await reveals(),0,'focus alone does not flash');
 await js(`changeVisibility(true);changeVisibility(false);changeVisibility(false)`);
 assert.equal(await reveals(),0,'ordinary uncovering does not flash');
 await js(`changeVisibility(true);window.dispatchEvent(new Event('capri:fullscreen-ended'))`);
 assert.equal(await reveals(),0,'wait until the surface becomes visible');
 await js(`changeVisibility(false)`);
 assert.equal(await reveals(),1,'leaving fullscreen replays the tint once');
 await new Promise(r=>setTimeout(r,800));
 assert.equal(await reveals(),0);
 await js(`document.querySelector('.frame').classList.add('cp-pre');window.dispatchEvent(new Event('capri:fullscreen-ended'))`);
 assert.equal(await reveals(),0,'a hidden frame stays hidden');
 await js(`effects.windowArrival(document.querySelector('.frame'),{sound:false,reduced:()=>true});window.dispatchEvent(new Event('capri:fullscreen-ended'));delete document.hidden`);
 assert.equal(await reveals(),0,'reduced motion is respected');
 await js(`{
   const shape=document.createElement('div');
   shape.dataset.revealShape='alpha';
   shape.style.cssText='position:fixed;inset:0 auto auto 0;width:100px;height:100px;border-radius:50%;background:#000';
   document.body.append(shape);
   void effects.windowArrival(shape,{sound:false});
 }`);
 await new Promise(r=>setTimeout(r,55));
 const pixels=(await win.webContents.capturePage({x:0,y:0,width:100,height:100})).toBitmap();
 assert.ok(pixels[4*(50*100+50)+2]>80 && pixels[2]<100,'tint respects circular silhouette');
 await new Promise(r=>setTimeout(r,750));
 assert.equal(await js(`document.querySelector('[data-reveal-shape]').style.filter`),'');
 await js(`document.querySelector('.frame').classList.remove('cp-pre');window.cancelled=0;window.cancelExit=effects.settingsToPlayer(document.querySelector('.frame'),()=>cancelled++);cancelExit()`);await new Promise(r=>setTimeout(r,650));assert.equal(await js('cancelled'),0);win.destroy();console.log('Settings → player handoff passed, including cancellation on reopen. Screenshot: '+root);app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
