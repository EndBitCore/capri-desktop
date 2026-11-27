'use strict';
const {app,BrowserWindow,ipcMain,screen,shell}=require('electron'),path=require('node:path'),config=require('./config'),{resolveTheme,themeBg}=require('./themes'),{prepare}=require('./file-preview');
let win=null,data=null,serial=0,closeTimer=null,closing=false,from=null;
function close(){if(!win||win.isDestroyed())return;closing=true;win.webContents.send('preview:shut');const current=win;closeTimer=setTimeout(()=>{if(!current.isDestroyed())current.destroy();},850);}
function register(){
 app.on('before-quit',()=>{closing=true;clearTimeout(closeTimer);data?.dispose();});
 ipcMain.handle('preview:toggle',async(event,file)=>{if(event.sender!==require('./explorer-window').owner()?.webContents)throw Error('Откройте проводник.');return open(file);});
 const guard=e=>{if(e.sender!==win?.webContents)throw Error('Недоступно');};
 ipcMain.handle('preview:state',e=>{guard(e);const c=config.load();return {...data,dispose:undefined,theme:resolveTheme(c.theme),fps:c.fps,motion:c.motion,muted:c.muted,volume:c.muted?0:(c.sfxVol??70)/100};});
 ipcMain.handle('preview:open-file',async e=>{guard(e);const error=await shell.openPath(data.file);return {ok:!error,error};});
 ipcMain.on('preview:step',(e,direction)=>{guard(e);if(direction===1||direction===-1)require('./explorer-window').owner()?.webContents.send('explorer:preview-step',direction);});
 ipcMain.on('preview:window',(e,action)=>{guard(e);if(action==='ready'){const current=win,ticket=serial;require('./window-transition').arrive(current,from,()=>{if(ticket!==serial||closing)return;current.show();current.webContents.send('preview:visible');});}if(action==='close'){const current=win,ticket=++serial,start=require('./window-transition').point(current.getBounds());closing=true;clearTimeout(closeTimer);current.hide();require('./window-transition').travel(start,from).finally(()=>{if(ticket===serial&&!current.isDestroyed())current.destroy();});}});
}
async function open(file,cleanup){
 if(win&&!win.isDestroyed()&&data?.file===path.resolve(file)&&!closing){close();return {ok:true};}
 if(!win||win.isDestroyed()||closing)from=require('./window-transition').origin(require('./explorer-window').owner());
 const ticket=++serial;let next;try{next=await prepare(file);if(cleanup){const dispose=next.dispose;next.dispose=()=>{dispose();cleanup();};}}catch(error){cleanup?.();return {ok:false,error:error.message};}if(ticket!==serial){next.dispose();return {ok:false};}
 clearTimeout(closeTimer);closing=false;data?.dispose();data=next;
 if(win&&!win.isDestroyed()){win.show();win.focus();win.webContents.send('preview:changed');return {ok:true};}
 const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea,width=Math.min(840,area.width-30),height=Math.min(650,area.height-30);
 win=new BrowserWindow({width,height,x:Math.round(area.x+(area.width-width)/2),y:Math.round(area.y+(area.height-height)/2),minWidth:440,minHeight:300,frame:false,show:false,backgroundColor:themeBg(config.load().theme,'#17090f'),title:'Capri · '+data.name,parent:require('./explorer-window').owner()||undefined,webPreferences:{preload:path.join(__dirname,'..','preview-preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.setMenu(null);win.on('close',e=>{if(closing)return;e.preventDefault();close();});win.on('closed',()=>{++serial;clearTimeout(closeTimer);data?.dispose();data=null;win=null;closing=false;});win.loadURL('capri://app/src/renderer/preview.html');return {ok:true};
}
function changed(){if(win&&!win.isDestroyed())win.webContents.send('preview:settings');}
module.exports={register,open,changed};
