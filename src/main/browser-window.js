'use strict';
const {app,BrowserWindow,ipcMain,screen}=require('electron'),path=require('node:path'),config=require('./config'),{resolveTheme,themeBg}=require('./themes');
let win=null,backgroundResearch=false,quitting=false,from=null,closeSerial=0,ready=Promise.resolve(),researchQueue=Promise.resolve();
const owner=()=>win&&!win.isDestroyed()?win:null;
function register({mainOwner,savePreference}) {
  require('./browser').register({owner,restore:()=>{from=null;open();},controlOwner:mainOwner});
  app.on('before-quit',()=>{quitting=true;});
  ipcMain.handle('browser:open',event=>{if(event.sender!==mainOwner()?.webContents&&event.sender!==owner()?.webContents)throw Error('Недоступно');from=require('./window-transition').origin(mainOwner());open();return true;});
  ipcMain.handle('browser:prepare-exit',async event=>{if(event.sender!==owner()?.webContents)throw Error('Недоступно');await require('./mini-player').prepareHandoff();return true;});
  ipcMain.handle('browser:settings',event=>{if(event.sender!==owner()?.webContents)throw Error('Недоступно');const c=config.load();return {browserMiniPlayer:c.browserMiniPlayer!==false,webAlways:c.webAlways===true,browserOnlySearch:c.browserOnlySearch===true,theme:resolveTheme(c.theme),fps:c.fps,motion:c.motion,muted:c.muted,volume:c.muted?0:(c.sfxVol??70)/100};});
  ipcMain.handle('browser:preference',async(event,{key,value}={})=>{if(event.sender!==owner()?.webContents)throw Error('Недоступно');if(!['webAlways','browserOnlySearch','browserMiniPlayer'].includes(key)||typeof value!=='boolean')throw Error('Недопустимая настройка');if(savePreference)await savePreference(key,value);else{config.save({[key]:value});require('./mini-player').changed();changed();}return {browserMiniPlayer:config.load().browserMiniPlayer!==false,webAlways:config.load().webAlways===true,browserOnlySearch:config.load().browserOnlySearch===true};});
  ipcMain.on('browser:window',(event,action)=>{if(event.sender!==owner()?.webContents)return;if(action==='ready'){if(backgroundResearch)return;win.show();win.focus();win.webContents.send('browser:visible');}if(action==='close'){const current=win,ticket=++closeSerial,hide=()=>{if(ticket===closeSerial&&!current.isDestroyed())current.hide();};if(!require('./mini-player').releaseHandoff(hide))hide();}if(action==='minimize')win.minimize();if(action==='maximize')win.isMaximized()?win.unmaximize():win.maximize();});
}
function open(initialUrl,managed=false,background=false){
  ++closeSerial;
  if(owner()){if(!background){backgroundResearch=false;win.show();win.focus();win.webContents.send('browser:visible');}return win;}
  backgroundResearch=background;
  const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  win=new BrowserWindow({width:Math.min(1180,area.width-24),height:Math.min(830,area.height-24),minWidth:680,minHeight:480,frame:false,show:false,backgroundColor:themeBg(config.load().theme,'#110e18'),title:'Project Capricorn · Браузер',webPreferences:{autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'..','browser-window-preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});win.setMenu(null);
  win.on('close',event=>{if(quitting)return;event.preventDefault();win.webContents.send('browser:shut');});
  for(const name of ['maximize','unmaximize'])win.on(name,()=>win.webContents.send('browser:maximized',win.isMaximized()));
  win.on('closed',()=>{win=null;});ready=win.loadFile(path.join(__dirname,'..','renderer','browser.html'),{query:typeof initialUrl==='string'?{url:initialUrl,...(managed?{managed:"1"}:{})}:{}});return win;
}
function changed(){owner()?.webContents.send('browser:changed');}
function readPage(url,options){const task=researchQueue.then(async()=>{await navigate(url,{background:true});return require('./browser').readCurrent(options);});researchQueue=task.catch(()=>{});return task;}
async function navigate(url,{background=false}={}){const target=require('./browser').address(url);open(target,true,background);await ready;return require('./browser').navigate(target);}
module.exports={register,open,owner,changed,navigate,readPage};
