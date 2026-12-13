'use strict';
const {app}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');const root=require('node:fs').mkdtempSync(path.join(os.tmpdir(),'capri-player-live-'));app.setPath('userData',root);app.disableHardwareAcceleration();app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const config=require('../src/main/config'),mini=require('../src/main/mini-player');config.save({browserMiniPlayer:true,motion:'full'});
 let playing=false,volumeSet=null,title="Night City Radio",artwork="";mini.register({state:async()=>({title,artwork,source:'https://music.example.test',artist:'Capricorn · Browser Audio',playing,hasMedia:true,canPlay:true,canSeek:true,previous:true,next:true,volume:.5,duration:120,position:10}),control:async(action,value)=>{if(action==='volume')volumeSet=value;},sourceFrame:()=>null,restore:()=>{}});
 mini.open({from:{x:100,y:100,width:800,height:600}});const wait=ms=>new Promise(r=>setTimeout(r,ms));await wait(1800);const win=mini.owner();assert(win);assert(win.isVisible(),'Player must be visible after loading in its isolated session');assert(win.webContents.getURL().startsWith('file:'));assert.equal(await win.webContents.executeJavaScript('document.querySelector("#radio-title").textContent'),'Night City Radio');assert.equal(win.isResizable(),true);
 assert.equal(await win.webContents.executeJavaScript(`document.querySelector('#favorite')===null`),true);assert.equal(await win.webContents.executeJavaScript(`document.querySelector('#radio-vol').getBoundingClientRect().width>20`),true);await win.webContents.executeJavaScript(`document.querySelector('#radio-vol').value=30;document.querySelector('#radio-vol').dispatchEvent(new Event('change'))`);await wait(100);assert.equal(volumeSet,.3);
 await fs.writeFile(path.join(root,'player.png'),(await win.webContents.capturePage()).toPNG());
 const palette=()=>win.webContents.executeJavaScript("document.getElementById('radio-win').style.getPropertyValue('--rp-c1')");
 await win.webContents.executeJavaScript(`const sample=document.createElement('canvas');const context=sample.getContext('2d');context.fillStyle='#3366ff';context.fillRect(0,0,300,150);document.getElementById('radio-cover-img').src=sample.toDataURL();void 0`);
 async function expectPalette(expected){
   const deadline=Date.now()+1400;
   while(Date.now()<deadline){
     if((await palette()).toLowerCase()===expected.toLowerCase())return;
     await wait(40);
   }
   assert.equal((await palette()).toLowerCase(),expected.toLowerCase());
 }
 playing=true;await expectPalette('#3366ff');
 const makeCover=color=>win.webContents.executeJavaScript(`(() => {
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   ctx.fillStyle=${JSON.stringify(color)};ctx.fillRect(0,0,canvas.width,canvas.height);
   return canvas.toDataURL();
 })()`);
 artwork=await makeCover('#2277dd');await expectPalette('#2277dd');
 title='Next track';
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
 playing=false;await expectPalette('#F51657');
 win.setSize(480,228);await wait(400);assert.equal(config.load().miniPlayerSize.width,480);mini.hide();mini.open();await wait(650);assert.equal(win.getSize()[0],480);
 config.save({browserMiniPlayer:false});mini.changed();assert.equal(win.isVisible(),false);mini.open();assert.equal(win.isVisible(),false);config.save({browserMiniPlayer:true});mini.changed();mini.open();await wait(650);assert.equal(win.isVisible(),true);
 win.destroy();console.log('Real player window passed: isolated-session file loading, lightning reveal, resizing persistence, behaviour off/on. Screenshot: '+root);app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
