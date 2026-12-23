'use strict';
const {app}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');const root=require('node:fs').mkdtempSync(path.join(os.tmpdir(),'capri-player-live-'));app.setPath('userData',root);app.disableHardwareAcceleration();app.on('window-all-closed',()=>{});
// This test waits for rendered frames even when the desktop player is behind another app.
app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');
app.whenReady().then(async()=>{
 const config=require('../src/main/config'),mini=require('../src/main/mini-player');config.save({browserMiniPlayer:true,motion:'full',playerStyle:'classic',miniPlayerSize:{width:480,height:228}});
 let playing=false,volumeSet=null,title="Night City Radio",artwork="";mini.register({state:async()=>({title,artwork,sources:[{key:'capri',title,app:'Capri'}],source:'https://music.example.test',artist:'Capricorn · Browser Audio',playing,hasMedia:true,canPlay:true,canSeek:true,previous:true,next:true,volume:.5,duration:120,position:10}),control:async(action,value)=>{if(action==='volume')volumeSet=value;},sourceFrame:()=>null,restore:()=>{}});
 mini.open({from:{x:100,y:100,width:800,height:600}});const wait=ms=>new Promise(r=>setTimeout(r,ms));await wait(1800);const win=mini.owner();assert(win);assert(win.isVisible(),'Player must be visible after loading in its isolated session');assert(win.webContents.getURL().startsWith('file:'));assert.equal(await win.webContents.executeJavaScript('document.querySelector("#radio-title").textContent'),'Night City Radio');assert.equal(win.isResizable(),false);assert.deepEqual(win.getSize(),[390,200]);
 assert.equal(await win.webContents.executeJavaScript(`document.querySelector('#favorite')===null`),true);assert.equal(await win.webContents.executeJavaScript(`document.querySelector('#radio-vol').getBoundingClientRect().width>20`),true);await win.webContents.executeJavaScript(`document.querySelector('#radio-vol').value=30;document.querySelector('#radio-vol').dispatchEvent(new Event('change'))`);await wait(100);assert.equal(volumeSet,.3);
 await fs.writeFile(path.join(root,'player.png'),(await win.webContents.capturePage()).toPNG());
 assert.equal(await win.webContents.executeJavaScript("document.querySelector('#sources').hidden"),true);
 assert.equal(await win.webContents.executeJavaScript("document.querySelector('#radio-disc').closest('[title]')?.title || ''"),'');
 assert.equal(await win.webContents.executeJavaScript(`import('./js/audio-waveform.mjs').then(module=>module.loadScratchProcessor()).then(()=>true)`),true);
 const spinCheck=await win.webContents.executeJavaScript(`(async()=>{
   const {AudioWaveform}=await import('./js/audio-waveform.mjs');
   const wave=Object.create(AudioWaveform.prototype);
   wave.context=new AudioContext();
   wave.vinyl={fftSize:8192,getFloatTimeDomainData:data=>data.fill(.02)};
   try{
     wave.spin(1,.01);
     const forward=wave.groove.node;
     wave.spin(3,.01);
     const continuous=wave.groove.node===forward;
     wave.spin(-2,.01);
     // Scratch playback caps fast turns at 1.35x. AudioParam stores a float32.
     const reversed=wave.groove.node!==forward&&wave.groove.node.playbackRate.value===Math.fround(1.35);
     wave.endSpin();
     return continuous&&reversed&&!wave.needle&&!wave.groove;
   }finally{await wave.context.close();}
 })()`);
 assert.equal(spinCheck,true);
 const palette=()=>win.webContents.executeJavaScript("document.getElementById('radio-win').style.getPropertyValue('--rp-c1')");
 async function expectPalette(expected,tolerance=0){
   const matches=actual=>/^#[0-9a-f]{6}$/i.test(actual)&&[1,3,5].every(i=>
     Math.abs(parseInt(actual.slice(i,i+2),16)-parseInt(expected.slice(i,i+2),16))<=tolerance);
   const deadline=Date.now()+6500;
   while(Date.now()<deadline){
     if(matches(await palette()))return;
     await wait(40);
   }
   assert.ok(matches(await palette()), JSON.stringify(await win.webContents.executeJavaScript(`({
     palette: document.getElementById('radio-win').getAttribute('style'),
     cover: document.getElementById('radio-cover-img').src.slice(0,100),
     playing: document.getElementById('radio-win').classList.contains('is-playing')
   })`)));
 }
 const makeCover=(color,accent)=>win.webContents.executeJavaScript(`(() => {
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   ctx.fillStyle=${JSON.stringify(color)};ctx.fillRect(0,0,canvas.width,canvas.height);
   const accent=${JSON.stringify(accent ?? null)};
   if(accent){ctx.fillStyle=accent;ctx.fillRect(0,0,canvas.width,canvas.height/4);}
   return canvas.toDataURL();
 })()`);
 playing=true;artwork=await makeCover('#26354b','#e86032');await expectPalette('#e86032',3);
 artwork=await makeCover('#151515','#eeeeee');await expectPalette('#a7a7a7');
 artwork=await makeCover('#3366ff');await expectPalette('#3366ff');
 artwork=await makeCover('#2277dd');await expectPalette('#2277dd');
 title='Next track';artwork='';
 await wait(750);
 assert.match(await win.webContents.executeJavaScript("document.querySelector('#radio-cover-img').src"),/radioport-default\.svg$/);
 artwork=await makeCover('#e86032');await expectPalette('#e86032');
 const imageData=Buffer.from((await makeCover('#2277dd')).split(',')[1],'base64');
 const coverServer=require('node:http').createServer((_request,response)=>{
   response.writeHead(200,{'Content-Type':'image/png'});response.end(imageData);
 });
 await new Promise(resolve=>coverServer.listen(0,'127.0.0.1',resolve));
 try{
   artwork=`http://127.0.0.1:${coverServer.address().port}/cover.png`;
   await expectPalette('#2277dd');
 }finally{coverServer.close();}
 playing=false;artwork='';await wait(850);await expectPalette('#2277dd');
 config.save({playerStyle:'vinyl'});mini.changed();assert.deepEqual(win.getSize(),[448,200]);assert.equal(win.isResizable(),false);
 await win.webContents.executeJavaScript(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
 assert.equal(await win.webContents.executeJavaScript(`(() => {
   const disc=document.querySelector('#radio-disc').getBoundingClientRect();
   const panel=document.querySelector('#radio-win').getBoundingClientRect();
   return disc.width===174 && disc.top>=0 && disc.bottom<=innerHeight &&
     panel.right<=innerWidth && panel.bottom<=innerHeight;
 })()`),true);
 assert.equal(await win.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.vinyl-art-layer.active')).opacity`),'1');
 await fs.writeFile(path.join(root,'vinyl.png'),(await win.webContents.capturePage()).toPNG());
 mini.hide();mini.open({defer:true,from:{x:100,y:100,width:800,height:600}});
 assert.equal(await mini.prepareHandoff(),true);assert.equal(win.isVisible(),false);
 let sourceHidden=0;assert.equal(mini.releaseHandoff(()=>sourceHidden++),true);
 await wait(1550);assert.equal(sourceHidden,1);assert.equal(win.isVisible(),true);assert.deepEqual(win.getSize(),[448,200]);
 config.save({playerStyle:'classic'});mini.changed();assert.deepEqual(win.getSize(),[390,200]);
 config.save({browserMiniPlayer:false});mini.changed();assert.equal(win.isVisible(),false);mini.open();assert.equal(win.isVisible(),false);config.save({browserMiniPlayer:true});mini.changed();mini.open();await wait(650);assert.equal(win.isVisible(),true);
 win.destroy();console.log('Real player window passed: isolated-session file loading, red reveal, fixed compact dimensions, behaviour off/on. Screenshot: '+root);app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
