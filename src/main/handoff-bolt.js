'use strict';
const {BrowserWindow}=require('electron'),path=require('node:path'),config=require('./config');
let activeEnd=null;
function strike(from,to,onReady){return new Promise(resolve=>{
 activeEnd?.();
 const padding=80,r=from.window||{x:from.x-90,y:from.y-60,width:180,height:120},x=Math.floor(Math.min(r.x,from.x,to.x)-padding),y=Math.floor(Math.min(r.y,from.y,to.y)-padding),width=Math.ceil(Math.max(r.x+r.width,from.x,to.x)-x+padding),height=Math.ceil(Math.max(r.y+r.height,from.y,to.y)-y+padding);
 const window=new BrowserWindow({x,y,width,height,show:false,frame:false,transparent:true,backgroundColor:'#00000000',alwaysOnTop:true,skipTaskbar:true,focusable:false,webPreferences:{autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'..','handoff-preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}});window.setIgnoreMouseEvents(true);let finished=false;
 const end=()=>{if(finished)return;finished=true;if(activeEnd===end)activeEnd=null;clearTimeout(timer);if(!window.isDestroyed())window.destroy();resolve();};activeEnd=end;const timer=setTimeout(end,1400);window.on('closed',end);
 window.webContents.on('ipc-message',(_event,channel)=>{if(channel==='handoff:ready'&&!finished){window.showInactive();window.webContents.send('handoff:run');onReady?.();}if(channel==='handoff:impact')resolve();if(channel==='handoff:done')end();});
 window.loadFile(path.join(__dirname,'..','renderer','handoff.html'),{query:{outline:from.outline||'',ax:String(from.x-x),ay:String(from.y-y),bx:String(to.x-x),by:String(to.y-y),rx:String(r.x-x),ry:String(r.y-y),rw:String(r.width),rh:String(r.height),volume:String(config.load().muted?0:(config.load().sfxVol??70)/100)}}).catch(end);
});}
module.exports={strike};

