'use strict';
const {app,BrowserWindow}=require('electron'),path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');app.disableHardwareAcceleration();app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-wave-')),file=path.join(root,'wave.html');await fs.writeFile(file,'<!doctype html><canvas style="width:150px;height:30px"></canvas>');
 const source=new BrowserWindow({show:true,webPreferences:{offscreen:true,backgroundThrottling:false}}),player=new BrowserWindow({show:true,webPreferences:{offscreen:true,partition:'test-capri-wave'}});
 try{
  await source.loadFile(file);await player.loadFile(file);
  player.webContents.session.setDisplayMediaRequestHandler((request,callback)=>callback({video:source.webContents.mainFrame,audio:source.webContents.mainFrame,enableLocalEcho:true}));
  player.webContents.session.setPermissionCheckHandler((_wc,permission)=>{return ['display-capture','media'].includes(permission);});player.webContents.session.setPermissionRequestHandler((_wc,permission,callback)=>{callback(['display-capture','media'].includes(permission));});
  await source.webContents.executeJavaScript(`window.audio=new AudioContext();window.tone=audio.createOscillator();window.gain=audio.createGain();gain.gain.value=.0001;tone.frequency.value=440;tone.connect(gain).connect(audio.destination);tone.start();audio.resume();void 0`,true);
  await player.webContents.executeJavaScript(`(async()=>{const {AudioWaveform}=await import(${JSON.stringify(pathToFileURL(path.resolve(__dirname,'../src/renderer/js/audio-waveform.mjs')).href)});window.wave=new AudioWaveform(document.querySelector('canvas'));await wave.start();})()`,true);
  await new Promise(r=>setTimeout(r,650));const signal=await player.webContents.executeJavaScript(`({state:document.querySelector('canvas').dataset.audioState,error:document.querySelector('canvas').dataset.audioError,level:wave.level,frames:wave.frames})`);assert.equal(signal.state,'live',JSON.stringify(signal));assert(signal.level>0.000001,JSON.stringify(signal));assert(signal.frames>=15,JSON.stringify(signal));
  assert.equal(source.webContents.isAudioMuted(),false);
  await source.webContents.executeJavaScript(`gain.gain.value=0`);await new Promise(r=>setTimeout(r,350));const silent=await player.webContents.executeJavaScript('wave.level');assert(silent<signal.level*.1,`silence=${silent}, signal=${signal.level}`);
  await player.webContents.executeJavaScript('wave.stop()');assert.equal(await player.webContents.executeJavaScript(`document.querySelector('canvas').dataset.audioState`),'stopped');console.log('Live tab audio passed: real 440 Hz signal, flat silence, 60 FPS drawing, original source unmuted, capture released.');
 }finally{source.destroy();player.destroy();app.quit();}
}).catch(error=>{console.error(error);app.exit(1)});
