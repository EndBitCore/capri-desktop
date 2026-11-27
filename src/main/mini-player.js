'use strict';
const {app,BrowserWindow,ipcMain,screen,systemPreferences}=require('electron'),path=require('node:path'),config=require('./config'),{resolveTheme,themeBg}=require('./themes'),handoffBolt=require('./handoff-bolt');
let win=null,controller=null,poll=null,closing=false,closeTimer=null,polling=false,quitting=false,from=null,moving=null,target=null,ready=false,requested=false,captureActive=false,captureUntil=0;
let deferred=false,preparedHandoff=null,readyResolve=null,readyPromise=Promise.resolve(),handoffVersion=0;
function hide(){++handoffVersion;deferred=false;preparedHandoff?.then(p=>p?.cancel());preparedHandoff=null;requested=false;captureActive=false;captureUntil=0;clearInterval(poll);poll=null;clearInterval(moving);moving=null;clearTimeout(closeTimer);if(win&&!win.isDestroyed()){win.webContents.send('mini-player:hidden');win.hide();if(target)win.setBounds(target);}closing=false;}
async function push(){if(!win||win.isDestroyed()||!win.isVisible()||polling)return;const current=win,ticket=handoffVersion;polling=true;try{const state=await controller.state();if(current!==win||current.isDestroyed()||!current.isVisible()||ticket!==handoffVersion)return;if(state)current.webContents.send('mini-player:state',state);}catch(error){if(current===win&&!current.isDestroyed()&&ticket===handoffVersion)current.webContents.send('mini-player:error',error.message);}finally{polling=false;}}
async function pauseAndHide(){closing=true;const ticket=++handoffVersion;try{await controller.control('pause');}catch{}if(ticket===handoffVersion)hide();}
function allowCapture(request,callback){
 const source=controller.sourceFrame?.();
 if(!win||win.isDestroyed()||!win.isVisible()||request.frame!==win.webContents.mainFrame||!source||source.isDestroyed()){callback(null);return;}
 // Capture only this browser tab. Local playback remains audible; no system loopback or microphone.
 captureUntil=0;captureActive=true;callback({video:source,audio:source,enableLocalEcho:true});
}
function register(callbacks){
 controller=callbacks;const guard=e=>{if(e.sender!==win?.webContents)throw Error('Недоступно');};
 ipcMain.handle('mini-player:state',e=>{guard(e);const c=config.load();return {theme:resolveTheme(c.theme),fps:c.fps,motion:c.motion,muted:c.muted,volume:c.muted?0:(c.sfxVol??70)/100};});
 ipcMain.handle('mini-player:action',async(e,action,value)=>{guard(e);try{if(action==='restore'){hide();controller.restore();return {ok:true};}if(!['toggle','pause','play','previous','next','seek','volume'].includes(action))throw Error('Неизвестная команда');if(['seek','volume'].includes(action)&&!Number.isFinite(value))throw Error('Некорректное значение');await controller.control(action,value);await push();return {ok:true};}catch(error){return {ok:false,error:error.message};}});
 ipcMain.on('mini-player:window',async(e,action)=>{guard(e);if(action==='closing')closing=true;if(action==='ready'){ready=true;readyResolve?.();show();}if(action==='capture-ready'){captureUntil=0;captureActive=true;}if(action==='capture-failed'){captureUntil=0;captureActive=false;}if(action==='closed')hide();if(action==='pause-close')await pauseAndHide();});
 app.on('before-quit',()=>{quitting=true;closing=true;clearInterval(poll);clearInterval(moving);clearTimeout(closeTimer);});
}
function show(direct=false){
 if(!win||win.isDestroyed()||!ready||!requested||deferred)return;closing=false;clearInterval(moving);
 const cfg=config.load();let reduced=cfg.motion==='reduced';try{reduced ||= cfg.motion!=='full'&&systemPreferences.getAnimationSettings().prefersReducedMotion;}catch{}
 const origin=from,ticket=handoffVersion,current=win;from=null;
 const reveal=()=>{if(!requested||win!==current||current.isDestroyed()||ticket!==handoffVersion)return;const visible=current.isVisible();current.setIgnoreMouseEvents(false);current.setBounds(target);current.showInactive();if(!visible)current.webContents.send('mini-player:visible');clearInterval(poll);poll=setInterval(push,800);poll.unref?.();push();startWave();};
 if(!reduced&&!direct&&origin){
  win.setBounds(target);
  Promise.resolve().then(()=>handoffBolt.strike({x:origin.x+origin.width*.75,y:origin.y+origin.height*.8,window:origin},{...require('./window-transition').point(handoffBolt.surface?.(current)||target),arrival:true})).then(reveal,reveal);
 }else reveal();
 clearInterval(poll);poll=setInterval(push,800);poll.unref?.();push();
}
function startWave(){if(!controller.sourceFrame?.())return;captureUntil=Date.now()+5000;win?.webContents.executeJavaScript('window.__startSpectrum?.();void 0',true).catch(()=>{});}
function open(options={}){
 if(!controller||config.load().browserMiniPlayer===false)return;++handoffVersion;clearTimeout(closeTimer);const wasClosing=closing;closing=false;requested=true;deferred=options.defer===true;from=options.from||null;if(win&&!win.isDestroyed()){if(wasClosing){win.webContents.send('mini-player:visible');startWave();}if(!deferred&&!win.isVisible())show();return;}
 const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea,saved=config.load().miniPlayerSize||{},width=Math.min(Math.max(290,Number(saved.width)||290),area.width-20),height=Math.min(Math.max(178,Number(saved.height)||178),area.height-20);
 target={width,height,x:area.x+area.width-width-12,y:area.y+area.height-height-12};ready=false;readyPromise=new Promise(resolve=>readyResolve=resolve);
 win=new BrowserWindow({...target,show:false,frame:false,resizable:true,minWidth:290,minHeight:178,alwaysOnTop:true,skipTaskbar:true,backgroundColor:themeBg(config.load().theme,'#17090f'),title:'Capri · RADIOPORT',webPreferences:{partition:'capri-mini-player',autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'..','mini-player-preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.setMenu(null);
 let resizeTimer;win.on('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(win&&!win.isDestroyed()&&win.isVisible()){const bounds=win.getBounds();target={...bounds};config.save({miniPlayerSize:{width:bounds.width,height:bounds.height}});}},250);});
 win.on('move',()=>{if(win&&!win.isDestroyed()&&win.isVisible())target={...win.getBounds()};});
 win.webContents.session.setDisplayMediaRequestHandler(allowCapture);
 win.webContents.session.setPermissionCheckHandler((wc,permission)=>wc===win?.webContents&&(permission==='display-capture'||permission==='media'&&(captureActive||Date.now()<captureUntil)));
 win.webContents.session.setPermissionRequestHandler((wc,permission,callback)=>callback(wc===win?.webContents&&(permission==='display-capture'||permission==='media'&&Date.now()<captureUntil)));
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.on('close',e=>{if(closing||quitting)return;e.preventDefault();closing=true;win.webContents.send('mini-player:shut');const ticket=handoffVersion;closeTimer=setTimeout(()=>{if(ticket===handoffVersion)pauseAndHide();},850);});
 win.on('closed',()=>{clearTimeout(resizeTimer);clearInterval(poll);clearInterval(moving);poll=null;clearTimeout(closeTimer);win=null;ready=false;});win.loadFile(path.join(__dirname,'..','renderer','mini-player.html')).catch(error=>{console.error('[capri] mini-player:',error.message);});
}
async function prepareHandoff(){if(!deferred||!requested)return false;await readyPromise;return Boolean(deferred&&requested);}
function releaseHandoff(hideSource){if(!deferred||!requested)return false;const ticket=++handoffVersion;const plan=preparedHandoff;preparedHandoff=null;deferred=false;from=null;Promise.resolve(plan).then(async effect=>{if(ticket!==handoffVersion){effect?.cancel();return;}if(effect)await effect.run(hideSource);else hideSource();if(ticket===handoffVersion)show(true);});return true;}
function changed(){if(config.load().browserMiniPlayer===false)hide();if(win&&!win.isDestroyed())win.webContents.send('mini-player:changed');}
module.exports={register,open,hide,changed,allowCapture,prepareHandoff,releaseHandoff,owner:()=>win};
