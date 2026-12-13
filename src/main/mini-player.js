'use strict';
const {app,BrowserWindow,ipcMain,screen,systemPreferences}=require('electron'),path=require('node:path'),config=require('./config'),{resolveTheme,themeBg}=require('./themes'),handoffBolt=require('./handoff-bolt');
function createPlayer(standalone=false){
const channel=name=>(standalone?'island:':'mini-player:')+name;
const wantsIsland=cfg=>standalone||cfg.miniPlayerView==='island';
let win=null,controller=null,poll=null,closing=false,closeTimer=null,polling=false,quitting=false,from=null,moving=null,target=null,ready=false,requested=false,captureActive=false,captureUntil=0;
let deferred=false,preparedHandoff=null,readyResolve=null,readyPromise=Promise.resolve(),handoffVersion=0;
let island=false, position='center', display, expanded=false;
let desktopActive=false,previousStyle,queueBounds=null;
let lastFrame=null,manualOpen=false,lastArtwork=null,artworkTrack='';
let publishLedge=()=>{};
function ledge(){
 if(island||!win||win.isDestroyed()||!win.isVisible())return null;
 const {x,y,width,height}=win.getBounds();
 return {x:x+126,y:y+height-133,w:width-140};
}
function geometry(cfg) {
 const area=island ? display.bounds||display.workArea : display.workArea;
 const saved=cfg.miniPlayerSize||{};
 const width=Math.min(area.width-20,island?(expanded?432:212):cfg.playerStyle==='vinyl'?448:saved.width>=390&&saved.width<=540?saved.width:432);
 const height=Math.min(area.height-20,!island&&cfg.playerStyle==='vinyl'?216:island?(expanded?458:38):saved.height>=200&&saved.height<=260?saved.height:208);
 const offset=position==='left'?12:position==='right'?area.width-width-12:Math.round((area.width-width)/2);
 return {width,height,x:area.x+(island?offset:area.width-width-12),y:island?area.y:area.y+area.height-height-12};
}
function layout(cfg,large=false){
 expanded=large;
 target=geometry(cfg);
 win.setBounds(target);
}
function toggleQueue(open){
 if(!win||win.isDestroyed()||island||config.load().playerStyle!=='vinyl')return 0;
 if(open){
   if(queueBounds)return queueBounds.extra;
   const bounds=win.getBounds();
   const area=screen.getDisplayMatching(bounds).workArea;
   const extra=Math.min(178,area.width-bounds.width);
   if(extra<120)return 0;
   queueBounds={bounds,extra};
   win.setMaximumSize(540+extra,360);
   win.setBounds({...bounds,x:Math.max(area.x,bounds.x-extra),width:bounds.width+extra});
   return extra;
 }
 if(queueBounds){
   const {bounds}=queueBounds;
   queueBounds=null;
   win.setBounds(bounds);
   win.setMaximumSize(540,360);
 }
 return 0;
}
function notifySettings(){
 require('./mainframe').owner()?.webContents.send('mf:changed');
}
function dismiss(){
 config.save({browserMiniPlayer:false});
 hide();
 notifySettings();
}
function protect(){
 win.setContentProtection?.(island);
 const pinned=island||!!config.load().playerPinned;
 win.setAlwaysOnTop?.(pinned,'floating');
 if(!pinned&&win.isVisible())require('./window-pin').desktop(win);
}
function hide(){toggleQueue(false);manualOpen=false;if(island&&win&&!win.isDestroyed())layout(config.load());++handoffVersion;deferred=false;preparedHandoff?.then(p=>p?.cancel());preparedHandoff=null;requested=false;captureActive=false;captureUntil=0;clearInterval(poll);poll=null;clearInterval(moving);moving=null;clearTimeout(closeTimer);if(win&&!win.isDestroyed()){win.webContents.send('mini-player:hidden');win.hide();if(target)win.setBounds(target);}closing=false;}
function shutdown(){quitting=true;hide();closing=true;if(win&&!win.isDestroyed())win.destroy();}
async function push(){if(!win||win.isDestroyed()||polling)return;if(requested&&!closing&&!quitting&&!deferred&&ready&&(win.isMinimized?.()||!win.isVisible())){if(win.isMinimized?.())win.restore();win.showInactive();protect();desktopActive=false;}if(!win.isVisible())return;const current=win,ticket=handoffVersion;
 polling=true;
 try{
   if(!island&&current.getNativeWindowHandle&&!config.load().playerPinned){
     const native=require('./window-pin');
     const focused=native.desktopFocused();
     if(focused&&!desktopActive)current.moveTop();
     if(!focused&&desktopActive&&!current.isFocused())native.desktop(current);
     desktopActive=focused;
   }
   let state=await controller.state();if(current!==win||current.isDestroyed()||!current.isVisible()||ticket!==handoffVersion)return;const source=controller.sourceFrame?.();
 if(source!==lastFrame){lastFrame=source;current.webContents.send('mini-player:reset-audio');if(source)startWave();}
 if(state){
   const sourceId=String(state.sourceId||state.key||'');
   const track=JSON.stringify([sourceId,state.mediaId,state.title,state.artist]);
   if(track!==artworkTrack){
     lastArtwork=null;
     artworkTrack=track;
   }
   const sameCover=state.artwork&&lastArtwork===state.artwork;
   current.webContents.send('mini-player:state',sameCover?{...state,artwork:null,reuseArtwork:true}:state);
   lastArtwork=state.artwork;
 }}catch(error){if(current===win&&!current.isDestroyed()&&ticket===handoffVersion)current.webContents.send('mini-player:error',error.message);}finally{polling=false;}}
async function pauseAndHide(){closing=true;const ticket=++handoffVersion;try{await controller.control('stop');}catch{}if(ticket===handoffVersion)hide();}
function allowCapture(request,callback){
 const source=controller.sourceFrame?.();
 if(!win||win.isDestroyed()||!win.isVisible()||request.frame!==win.webContents.mainFrame||!source||source.isDestroyed()){callback(null);return;}
 // Capture only this browser tab. Local playback remains audible; no system loopback or microphone.
 captureUntil=0;captureActive=true;callback({video:source,audio:source,enableLocalEcho:true});
}
function register(callbacks){
 controller=callbacks;const guard=e=>{if(e.sender!==win?.webContents)throw Error('Недоступно');};
 ipcMain.handle(channel('state'),e=>{guard(e);const c=config.load();return {island,expanded,position,pinned:!!c.playerPinned,auto:c.browserMiniPlayer!==false,timers:(c.reminders||[]).filter(r=>r.timer).map(({id,at})=>({id,at})),playerStyle:c.playerStyle,theme:resolveTheme(c.theme),fps:c.fps,motion:c.motion,muted:c.muted,volume:c.muted?0:(c.sfxVol??70)/100};});
 ipcMain.handle(channel('action'),async(e,action,value,target)=>{guard(e);try{
 if(action==='queue-panel')return {ok:true,width:toggleQueue(value===true)};
 if(action==='hide'){dismiss();return {ok:true};}
 if(action==='pin'||action==='auto'){
   const key=action==='pin'?'playerPinned':'browserMiniPlayer';
   if(action==='auto')manualOpen=true;
   config.save({[key]:config.load()[key]!==true});
   protect();win.webContents.send('mini-player:changed');notifySettings();return {ok:true,pinned:!!config.load().playerPinned};
 }
 if(action==='restore'){if(!island)hide();controller.restore();return {ok:true};}if(!['stop','source','toggle','pause','play','previous','next','seek','volume','queue','repeat','shuffle'].includes(action))throw Error('Неизвестная команда');if(['seek','volume'].includes(action)&&!Number.isFinite(value))throw Error('Некорректное значение');await controller.control(action,value,target);if(action!=='seek'&&action!=='volume')void push();return {ok:true};}catch(error){return {ok:false,error:error.message};}});
 ipcMain.on(channel('window'),async(e,action)=>{guard(e);if(island && (action==='expand'||action==='collapse'))layout(config.load(),action==='expand');
 if(action==='closing')closing=true;if(action==='ready'){lastArtwork=null;ready=true;readyResolve?.();show();}if(action==='capture-ready'){captureUntil=0;captureActive=true;}if(action==='capture-failed'){captureUntil=0;captureActive=false;}if(action==='closed')hide();if(action==='pause-close')await pauseAndHide();});
 ipcMain.handle(channel('screen'),async e=>{
   guard(e);
   if(!island||!win.isVisible())throw Error('Недоступно');
   return require('./files').screenshot(display);
 });

 app.on('before-quit',()=>{quitting=true;closing=true;clearInterval(poll);clearInterval(moving);clearTimeout(closeTimer);});
}
function show(direct=false){
 if(quitting||!win||win.isDestroyed()||!ready||!requested||deferred)return;closing=false;clearInterval(moving);
 const cfg=config.load();let reduced=cfg.motion==='reduced';try{reduced ||= cfg.motion!=='full'&&systemPreferences.getAnimationSettings().prefersReducedMotion;}catch{}
 const origin=from,ticket=handoffVersion,current=win;from=null;
 const reveal=()=>{if(!requested||win!==current||current.isDestroyed()||ticket!==handoffVersion)return;const visible=current.isVisible();current.setIgnoreMouseEvents(false);current.setBounds(target);current.showInactive();protect();if(!visible)current.webContents.send('mini-player:visible');clearInterval(poll);poll=setInterval(push,500);poll.unref?.();push();startWave();};
 if(!reduced&&!direct&&origin){
  win.setBounds(target);
  Promise.resolve().then(()=>handoffBolt.strike({x:origin.x+origin.width*.75,y:origin.y+origin.height*.8,window:origin},{...require('./window-transition').point(handoffBolt.surface?.(current)||target),arrival:true})).then(reveal,reveal);
 }else reveal();

}
function startWave(){lastFrame=controller.sourceFrame?.();if(!lastFrame)return;captureUntil=Date.now()+5000;win?.webContents.executeJavaScript('window.__startSpectrum?.();void 0',true).catch(()=>{});}
function open(options={}){
 if(quitting)return;
 if(quitting)return;
 if(!controller||(!standalone&&config.load().browserMiniPlayer===false&&!wantsIsland(config.load())&&!options.manual))return;++handoffVersion;clearTimeout(closeTimer);manualOpen ||= !!options.manual;const wasClosing=closing;closing=false;requested=true;deferred=options.defer===true;from=options.from||null;if(win&&!win.isDestroyed()){if(wasClosing){win.webContents.send('mini-player:visible');startWave();}if(!deferred&&(options.manual||!win.isVisible())){if(win.isMinimized?.())win.restore();show(true);}return;}
 const cfg=config.load();
 display=screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
 island=wantsIsland(cfg);position=cfg.islandPosition||'center';
 expanded=false;target=geometry(cfg);ready=false;readyPromise=new Promise(resolve=>readyResolve=resolve);
 win=new BrowserWindow({...target,show:false,frame:false,transparent:true,hasShadow:false,resizable:!island,minWidth:island?1:390,minHeight:island?1:200,maxWidth:540,maxHeight:island?480:cfg.playerStyle==='vinyl'?360:260,maximizable:false,fullscreenable:false,alwaysOnTop:island||!!cfg.playerPinned,minimizable:false,skipTaskbar:true,backgroundColor:'#00000000',title:'Capri · RADIOPORT',webPreferences:{partition:standalone?'capri-island':'capri-mini-player',additionalArguments:standalone?['--capri-island']:[],autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'..','mini-player-preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.setMenu(null);protect();
 for(const event of ['show','move','resize','hide','closed'])win.on(event,()=>publishLedge(ledge()));
 let resizeTimer;win.on('resize',()=>{if(island||queueBounds)return;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!island&&!queueBounds&&win&&!win.isDestroyed()&&win.isVisible()){const bounds=win.getBounds();target={...bounds};config.save({miniPlayerSize:{width:bounds.width,height:bounds.height}});}},250);});
 const currentWindow=win;
 const restoreDesktop=()=>setTimeout(()=>{
   if(win!==currentWindow||!requested||closing||quitting||deferred||!ready||win.isDestroyed())return;
   if(win.isMinimized())win.restore();
   if(!win.isVisible())win.showInactive();
   protect();
   desktopActive=false;
 },100);
 win.on('minimize',restoreDesktop);
 win.on('hide',restoreDesktop);
 win.on('blur',()=>{if(win===currentWindow&&!island&&!config.load().playerPinned)protect();});
 win.on('show',()=>{if(app.isReady?.())notifySettings();});
 win.on('move',()=>{if(!island&&!queueBounds&&win&&!win.isDestroyed()&&win.isVisible())target={...win.getBounds()};});
 win.webContents.session.setDisplayMediaRequestHandler(allowCapture);
 // Let the local player sample the colors of the exact cover it displays.
 // This rule is confined to this player's isolated session and image request.
 const contents=win.webContents;
 contents.session.webRequest?.onHeadersReceived({urls:['http://*/*','https://*/*']},(details,callback)=>{
   if(details.webContentsId!==contents.id||details.resourceType!=='image'||details.url!==lastArtwork){callback({});return;}
   const headers={...details.responseHeaders};
   for(const name of Object.keys(headers))if(name.toLowerCase()==='access-control-allow-origin')delete headers[name];
   headers['Access-Control-Allow-Origin']=['*'];
   callback({responseHeaders:headers});
 });
 win.webContents.session.setPermissionCheckHandler((wc,permission)=>wc===win?.webContents&&(permission==='display-capture'||permission==='media'&&(captureActive||Date.now()<captureUntil)));
 win.webContents.session.setPermissionRequestHandler((wc,permission,callback)=>callback(wc===win?.webContents&&(permission==='display-capture'||permission==='media'&&Date.now()<captureUntil)));
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('render-process-gone',()=>{if(requested&&!quitting&&!closing){ready=false;win.webContents.reload();}});
 win.on('close',e=>{if(closing||quitting)return;e.preventDefault();closing=true;win.webContents.send('mini-player:shut');const ticket=handoffVersion;closeTimer=setTimeout(()=>{if(ticket===handoffVersion)pauseAndHide();},850);});
 win.on('closed',()=>{clearTimeout(resizeTimer);clearInterval(poll);clearInterval(moving);poll=null;clearTimeout(closeTimer);win=null;ready=false;});win.loadFile(path.join(__dirname,'..','renderer','mini-player.html')).catch(error=>{console.error('[capri] mini-player:',error.message);});
}
async function prepareHandoff(){if(!deferred||!requested)return false;await readyPromise;return Boolean(deferred&&requested);}
function releaseHandoff(hideSource){if(!deferred||!requested)return false;const ticket=++handoffVersion;const plan=preparedHandoff;preparedHandoff=null;deferred=false;from=null;Promise.resolve(plan).then(async effect=>{if(ticket!==handoffVersion){effect?.cancel();return;}if(effect)await effect.run(hideSource);else hideSource();if(ticket===handoffVersion)show(true);});return true;}
function changed(){
 if(quitting)return;
 const cfg=config.load(),next=wantsIsland(cfg),align=cfg.islandPosition||'center';
 if(standalone&&cfg.miniPlayerView!=='both'){if(win?.isVisible())hide();return;}
 if(standalone&&!win?.isVisible())open();
 if(cfg.browserMiniPlayer===false&&!manualOpen&&!next&&win?.isVisible())hide();
 if(!win||win.isDestroyed()){if(next)open();return;}
 protect();
 if(next!==island||position!==align||previousStyle!==cfg.playerStyle){
   if(queueBounds){
     const {bounds}=queueBounds;queueBounds=null;win.setBounds(bounds);
   }
   previousStyle=cfg.playerStyle;
   island=next;position=align;
   win.setResizable(true);
   win.setMaximumSize(540,island?480:cfg.playerStyle==='vinyl'?360:260);
   win.setMinimumSize(island?1:390,island?1:200);
   protect();layout(cfg);win.setResizable(!island);publishLedge(ledge());
   if(island&&!win.isVisible())open();
 }
 win.webContents.send('mini-player:changed');
}
return {dismiss,shutdown,requested:()=>requested,ledge,onLedge:fn=>publishLedge=fn,register,open,hide,changed,allowCapture,prepareHandoff,releaseHandoff,owner:()=>win};
}
const player=createPlayer(),dock=createPlayer(true);
module.exports={...player,
 shutdown(){player.shutdown();dock.shutdown();},
 register(controller){
   player.register(controller);dock.register(controller);
   if(process.platform!=='win32'||!controller.state||!app.whenReady)return;
   let busy=false;
   const check=async()=>{
     if(!app.isReady()||busy||player.requested()||config.load().browserMiniPlayer===false)return;
     busy=true;
     try{
       const playing=controller.playing?await controller.playing():(await controller.state()).playing;
       if(playing&&!player.requested()&&config.load().browserMiniPlayer!==false)player.open();
     }catch(error){console.warn('[Capri] media check:',error.message);}
     finally{busy=false;}
   };
   const timer=setInterval(check,2200);
   timer.unref();
   app.once('before-quit',()=>clearInterval(timer));
 },
 changed(){player.changed();dock.changed();},
 islandOwner(){return config.load().miniPlayerView==='both'?dock.owner():player.owner();}
};
