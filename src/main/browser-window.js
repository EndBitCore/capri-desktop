'use strict';
const geometry=require('./window-geometry');
const {app,BrowserWindow,ipcMain,screen}=require('electron'),path=require('node:path'),config=require('./config'),{resolveTheme,themeBg}=require('./themes');
let win=null,backgroundResearch=false,quitting=false,closeSerial=0,ready=Promise.resolve();
const owner=()=>win&&!win.isDestroyed()?win:null;
let workspaceRestore=null, rendererReady=null;
let navigationQueue=Promise.resolve();
function navigateInOrder(task){const next=navigationQueue.then(task);navigationQueue=next.catch(()=>{});return next;}
function register({mainOwner,savePreference}) {
  require('./browser').register({owner,restore:()=>open(),controlOwner:mainOwner});
  app.on('before-quit',()=>{quitting=true;});
  ipcMain.handle('browser:open',event=>{if(event.sender!==mainOwner()?.webContents&&event.sender!==owner()?.webContents)throw Error('Недоступно');open();return true;});
  ipcMain.handle('browser:prepare-exit',async event=>{if(event.sender!==owner()?.webContents)throw Error('Недоступно');await require('./mini-player').prepareHandoff();return true;});
  const guard=event=>{if(event.sender!==owner()?.webContents)throw Error('Unauthorized');};
  ipcMain.handle('browser:workspace-plan',event=>{guard(event);const from=win.getBounds();return geometry.transition(from,workspaceRestore||screen.getDisplayMatching(from).bounds,!workspaceRestore);});
  ipcMain.handle('browser:expand-workspace',event=>{guard(event);const from=win.getBounds(),expanded=!workspaceRestore,target=workspaceRestore||screen.getDisplayMatching(from).bounds;if(expanded)workspaceRestore=from;win.setBounds(target);if(!expanded)workspaceRestore=null;win.webContents.send('browser:maximized',expanded);return geometry.transition(from,win.getBounds(),expanded);});
  ipcMain.handle('browser:settings',event=>{if(event.sender!==owner()?.webContents)throw Error('Недоступно');const c=config.load();return {glitterEnabled:c.glitterEnabled!==false,glitterAmount:c.glitterAmount??100,browserMiniPlayer:c.browserMiniPlayer!==false,webAlways:c.webAlways===true,browserOnlySearch:c.browserOnlySearch===true,theme:resolveTheme(c.theme),fps:c.fps,motion:c.motion,muted:c.muted,volume:c.muted?0:(c.sfxVol??70)/100,maximized:Boolean(workspaceRestore||win?.isMaximized?.())};});
  ipcMain.handle('browser:preference',async(event,{key,value}={})=>{if(event.sender!==owner()?.webContents)throw Error('Недоступно');if(!['webAlways','browserOnlySearch','browserMiniPlayer'].includes(key)||typeof value!=='boolean')throw Error('Недопустимая настройка');if(savePreference)await savePreference(key,value);else{config.save({[key]:value});require('./mini-player').changed();changed();}return {browserMiniPlayer:config.load().browserMiniPlayer!==false,webAlways:config.load().webAlways===true,browserOnlySearch:config.load().browserOnlySearch===true};});
  ipcMain.on('browser:resize',(event,bounds)=>{if(event.sender!==owner()?.webContents||!win||win.isDestroyed()||workspaceRestore||win.isMaximized()||!bounds||typeof bounds!=='object')return;const cur=win.getBounds();const area=screen.getDisplayMatching(cur).workArea;const next=geometry.browserBounds(cur,bounds,area);
    if(cur.x!==next.x||cur.y!==next.y||cur.width!==next.width||cur.height!==next.height)win.setBounds(next);});
  ipcMain.on('browser:window',(event,action)=>{if(event.sender!==owner()?.webContents)return;if(action==='ready'){rendererReady?.();rendererReady=null;if(backgroundResearch)return;win.show();win.focus();win.webContents.send('browser:visible');}if(action==='close'){const current=win,ticket=++closeSerial,hide=()=>{if(ticket===closeSerial&&!current.isDestroyed())current.hide();};if(!require('./mini-player').releaseHandoff(hide))hide();}if(action==='minimize')win.minimize();if(action==='maximize')win.webContents.send('browser:toggle-expand');});
}
function open(initialUrl,managed=false,background=false){
  ++closeSerial;
  if(owner()){if(!background){backgroundResearch=false;const visible=win.isVisible();win.show();win.focus();if(!visible)win.webContents.send('browser:visible');}return win;}
  backgroundResearch=background;
  const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  win=new BrowserWindow({width:Math.min(1180,area.width-24),height:Math.min(830,area.height-24),minWidth:680,minHeight:480,maximizable:false,fullscreenable:false,frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,show:false,title:'Project Capricorn · Браузер',webPreferences:{autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'..','browser-window-preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}});win.setMenu(null);
  win.on('close',event=>{if(quitting)return;event.preventDefault();win.webContents.send('browser:shut');});
  for(const name of ['maximize','unmaximize'])win.on(name,()=>win.webContents.send('browser:maximized',win.isMaximized()));
  win.on('closed',()=>{rendererReady?.();rendererReady=null;win=null;workspaceRestore=null;});
  // loadFile may resolve before the async module finishes restoring tab records.
  const initialized=new Promise(resolve=>{
    const timeout=setTimeout(resolve,10000);
    timeout.unref?.();
    rendererReady=()=>{clearTimeout(timeout);resolve();};
  });
  ready=win.loadFile(path.join(__dirname,'..','renderer','browser.html'),{query:typeof initialUrl==='string'?{url:initialUrl,...(managed?{managed:"1"}:{})}:{}}).then(()=>initialized);return win;
}
function changed(){owner()?.webContents.send('browser:changed');}
function readPage(url,options){
  if(!config.load().browserOnlySearch)return require('./network-fetch')(url).then(async response=>{
    if(!response.ok)throw Error('HTTP '+response.status);
    const html=await response.text(),page=require('./web').htmlToText(html);
    return {...page,url,html:options?.html?html:'',text:page.text.slice(0,options?.max||6000)};
  });
  return navigateInOrder(async()=>{await navigatePage(url,{background:true});return require('./browser').readCurrent(options);});
}
async function navigatePage(url,{background=false,reuse=false,from=null,signal}={}){signal?.throwIfAborted();const target=require('./browser').address(url);open(target,true,background||Boolean(from));await ready;signal?.throwIfAborted();const result=await require('./browser').navigate(target,{reuse});signal?.throwIfAborted();if(from){const current=win;if(current&&!current.isDestroyed()){backgroundResearch=false;current.show();current.focus();current.webContents.send('browser:visible');}}return result;}
function navigate(url,options){return navigateInOrder(()=>navigatePage(url,options));}
function searchImage(jpeg,{signal}={}){
  if(!config.load().browserOnlySearch)return require('./external-image-search').open(jpeg,{signal});
  return navigateInOrder(async()=>{
    signal?.throwIfAborted();
    open('https://lens.google.com/',true);
    await ready;
    signal?.throwIfAborted();
    return require('./browser').openImage(jpeg,{signal});
  });
}
module.exports={register,open,owner,changed,navigate,readPage,searchImage};
