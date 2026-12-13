'use strict';
const {BrowserWindow,ipcMain,app,screen}=require('electron');
const path=require('node:path'),config=require('./config');
const desktopOrder=require('./window-pin');
const {fitWidgetLayout}=require('../renderer/js/widget-layout.mjs');
const {dockOffset,touchingWidgets}=require('../renderer/js/widget-docking.mjs');
const windows=new Map(),types=['timer','queue','note','tasks','sys'];
const minimums={timer:[360,300],queue:[260,140],note:[260,160],tasks:[436,250],sys:[300,240]};
let quitting=false;
const GRID=8;
const displayFor=rect=>screen.getDisplayNearestPoint({x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)});
let guide=null,guideOwner=null,guideDisplay=null,guideTimer=null;
let lastPreview='',latestPlacement;
const boundsAnimations=new Map();

function animateBounds(win,to){
 clearInterval(boundsAnimations.get(win)?.timer);
 boundsAnimations.delete(win);
 if(win.isDestroyed())return;
 if(config.load().motion==='reduced'){win.setBounds(to);return;}
 const from=win.getBounds();
 if(from.width!==to.width||from.height!==to.height){
   const prepared=win.webContents.executeJavaScript?.(`(()=>{
     window.__widgetResizeAnimation?.cancel();
     const card=document.querySelector('#capri-shell');
     if(!card)return;
     const animation=card.animate([
       {transform:'translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.width/to.width},${from.height/to.height})',transformOrigin:'top left'},
       {transform:'none',transformOrigin:'top left'}
     ],{duration:230,fill:'backwards',easing:'cubic-bezier(.22,.8,.22,1)'});
     animation.pause();
     const play=()=>{clearTimeout(fallback);animation.play();};
     const fallback=setTimeout(play,100);
     window.addEventListener('resize',play,{once:true});
     window.__widgetResizeAnimation=animation;
   })()`);
   const resize=()=>{if(!win.isDestroyed())win.setBounds(to);};
   if(prepared)prepared.catch(()=>{}).then(resize);
   else resize();
   return;
 }
 const start=Date.now();
 const timer=setInterval(()=>{
   const t=Math.min(1,(Date.now()-start)/230),ease=1-(1-t)**3;
   if(!win.isDestroyed())win.setBounds({...to,x:Math.round(from.x+(to.x-from.x)*ease),y:Math.round(from.y+(to.y-from.y)*ease)});
   if(t===1||win.isDestroyed()){clearInterval(timer);boundsAnimations.delete(win);}
 },16);
 boundsAnimations.set(win,{timer,to});
}

function makeRoom(win,target,area,originals=null){
 const neighbours=[...windows.values()].filter(other=>other!==win&&!other.isDestroyed()&&!other.isAlwaysOnTop())
   .map(other=>({other,rect:originals?.get(other)||other.getBounds()}))
   .filter(({rect})=>rect.x>=area.x&&rect.y>=area.y&&rect.x+rect.width<=area.x+area.width&&rect.y+rect.height<=area.y+area.height);
 const local=rect=>({...rect,x:rect.x-area.x,y:rect.y-area.y});
 const placed=fitWidgetLayout([{id:win,...local(target)},...neighbours.map(({other,rect})=>({id:other,...local(rect)}))],area.width,14,area.height);
 const displaced=new Map();
 for(const {other,rect} of neighbours){
   const next=placed.get(other);
   if(next.y+next.height>area.height)continue;
   const to={...rect,x:next.x+area.x,y:next.y+area.y};
   if(to.x!==rect.x||to.y!==rect.y)displaced.set(other,{from:rect,to});
   const current=other.getBounds(),planned=boundsAnimations.get(other);
   if((planned?planned.to.x!==to.x||planned.to.y!==to.y:current.x!==to.x||current.y!==to.y))animateBounds(other,to);
 }
 return displaced;
}

function hideGrid(){
 clearTimeout(guideTimer);
 guideOwner=null;
 lastPreview='';
 if(guide&&!guide.isDestroyed())guide.hide();
}

function gridCoordinate(value,origin,size,length){
 const last=Math.max(0,Math.floor((size-length)/GRID)*GRID);
 return origin+Math.max(0,Math.min(last,Math.round((value-origin)/GRID)*GRID));
}

function previewGrid(rect,area){
 latestPlacement={rect,area};
 if(guide.webContents.isLoading?.())return;
 const x=rect.x-area.x;
 const y=rect.y-area.y;
 const style=JSON.stringify({left:`${x}px`,top:`${y}px`,width:`${rect.width}px`,height:`${rect.height}px`});
 if(lastPreview===style)return;
 lastPreview=style;
 guide.webContents.executeJavaScript?.(`Object.assign(document.getElementById('placement').style,${style});void 0`)?.catch(()=>{});
}

function prepareGrid(display){
 if(!guide||guide.isDestroyed()){
   guide=new BrowserWindow({...display.workArea,show:false,frame:false,transparent:true,focusable:false,
     skipTaskbar:true,resizable:false,hasShadow:false,backgroundColor:'#00000000',
     webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
   guide.setIgnoreMouseEvents(true);
   guide.once('ready-to-show',()=>{
     if(!guideOwner||quitting)return;
     if(latestPlacement)previewGrid(latestPlacement.rect,latestPlacement.area);
     guide.showInactive();
     desktopOrder.belowWindow(guide,guideOwner);
   });
   guide.loadURL('capri://app/src/renderer/widget-grid.html').catch(()=>hideGrid());
 }
}
function showGrid(widget,rect){
 if(quitting)return;
 const display=displayFor(rect);
 const firstMove=guideOwner!==widget||guideDisplay!==display.id;
 guideOwner=widget;
 guideDisplay=display.id;
 prepareGrid(display);
 if(firstMove){
   guide.setBounds(display.workArea);
   if(!guide.webContents.isLoading?.()){
     guide.showInactive();
     desktopOrder.belowWindow(guide,widget);
   }
 }
 previewGrid(rect,display.workArea);
 clearTimeout(guideTimer);
 guideTimer=setTimeout(hideGrid,15000);
}
function remember(type,bounds){
 const saved={...config.load().desktopFloaters};
 if(bounds)saved[type]=bounds;else delete saved[type];
 config.save({desktopFloaters:saved});
}
function show(type,rect){
 if(!types.includes(type))return;
 const area=screen.getDisplayNearestPoint({x:Math.round(rect.x),y:Math.round(rect.y)}).workArea;
 const [minWidth,minHeight]=minimums[type];
 const width=Math.min(area.width,Math.max(minWidth,Math.round(rect.width||460)));
 const height=Math.min(area.height,Math.max(minHeight,Math.round(rect.height||380)));
 const x=Math.max(area.x,Math.min(area.x+area.width-width,Math.round(rect.x)));
 const y=Math.max(area.y,Math.min(area.y+area.height-height,Math.round(rect.y)));
 const old=windows.get(type);
 if(old){placeOnDesktop(old,true);return;}
 const pinned=rect.pinned===true;
 const win=new BrowserWindow({x,y,width,height,minWidth:Math.min(minWidth,area.width),minHeight:Math.min(minHeight,area.height),show:false,frame:false,transparent:true,hasShadow:false,
   skipTaskbar:true,resizable:true,alwaysOnTop:pinned,title:'Capri · '+type,
   webPreferences:{preload:path.join(__dirname,'../backpack-preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
 windows.set(type,win);
 if(pinned)win.setAlwaysOnTop(true,'screen-saver');
 let timer;
 const save=()=>{if(!win.isDestroyed())remember(type,{...(win.widgetCompactBounds||win.getBounds()),pinned:win.isAlwaysOnTop()});};
 const changed=()=>{clearTimeout(timer);timer=setTimeout(save,180);};
 let drag=null;
 function placement(rect,area){
   let x=gridCoordinate(rect.x,area.x,area.width,rect.width),y=gridCoordinate(rect.y,area.y,area.height,rect.height);
   const neighbours=[...drag.originals].filter(([other])=>other!==win&&!other.isDestroyed()).map(([,bounds])=>bounds);
   const offset=drag.wasDocked||win.isAlwaysOnTop()||desktopOrder.altPressed?.()?null:dockOffset({...rect,x,y},neighbours);
   if(offset&&x+offset.x>=area.x&&x+offset.x+rect.width<=area.x+area.width&&y+offset.y>=area.y&&y+offset.y+rect.height<=area.y+area.height){x+=offset.x;y+=offset.y;}
   return {...rect,x,y};
 }
 win.on('move',changed);
 win.on('resize',changed);
 function previewMove(bounds){
   clearInterval(boundsAnimations.get(win)?.timer);boundsAnimations.delete(win);
   if(!drag){
     const neighbours=[...windows.values()].filter(other=>!other.isAlwaysOnTop()&&!other.isDestroyed());
     drag={wasDocked:touchingWidgets(win,neighbours,other=>other.getBounds()).length>1,originals:new Map(neighbours.map(other=>[other,other.getBounds()])),previewAt:0};
   }
   const area=displayFor(bounds).workArea;
   const target=placement(bounds,area);
   showGrid(win,target);
   if(!win.isAlwaysOnTop()&&Date.now()-drag.previewAt>=32){
     drag.previewAt=Date.now();
     makeRoom(win,target,area,drag.originals);
   }
 }
 function finishMove(){
   if(!drag)return; // Ignore programmatic frames and neighbour displacement.
   if(guideOwner===win)hideGrid();
   const rect=win.getBounds();
   const area=displayFor(rect).workArea;
   const originals=drag.originals;
   const {x,y}=placement(rect,area);
   drag=null;
   if(win.widgetCompactBounds)Object.assign(win.widgetCompactBounds,{x,y});
   if(x!==rect.x||y!==rect.y)win.setBounds({...rect,x,y});
   if(originals&&!win.isAlwaysOnTop())makeRoom(win,{...rect,x,y},area,originals);
   clearTimeout(timer);
   save();
 }
 let pointer=null;
 win.on('will-move',(_event,bounds)=>previewMove(bounds));
 win.on('moved',()=>{if(!pointer)finishMove();});
 win.widgetDrag=(phase,x,y)=>{
   if(phase==='start'){
     pointer={x,y,rect:win.getBounds()};
   }else if(pointer&&phase==='move'){
     const rect={...pointer.rect,x:Math.round(pointer.rect.x+x-pointer.x),y:Math.round(pointer.rect.y+y-pointer.y)};
     previewMove(rect);
     win.setBounds(rect);
   }else if(pointer&&phase==='end'){
     pointer=null;
     finishMove();
   }
 };
 win.once('ready-to-show',()=>{win.widgetReady=true;placeOnDesktop(win);save();prepareGrid(displayFor(win.getBounds()));});
 win.on('blur',()=>{if(pointer){pointer=null;finishMove();}if(guideOwner===win)hideGrid();placeOnDesktop(win,true);});
 win.on('close',()=>{clearTimeout(timer);if(win.widgetRemoved)remember(type,null);else save();});
 win.on('closed',()=>{if(guideOwner===win)hideGrid();windows.delete(type);if(!windows.size&&guide&&!guide.isDestroyed()){guide.destroy?.();guide=null;}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.loadURL('capri://app/src/renderer/new_datachip.html?widget='+type).catch(()=>win.destroy());
 win.widgetSave=save;
}
function placeOnDesktop(win,refresh=false){
 if(win.isDestroyed()||!win.widgetReady||quitting||guideOwner===win)return;
 if(win.isAlwaysOnTop()){
   win.widgetOnDesktop=false;
   if(win.isMinimized?.())win.restore();
   if(!win.isVisible?.())win.showInactive();
   return;
 }
 const onDesktop=process.platform!=='win32'||desktopOrder.desktopFocused()||[...windows.values()].some(w=>!w.isDestroyed()&&!w.isAlwaysOnTop()&&w.isFocused?.());
 if(!onDesktop&&win.isFocused?.())return;
 if(onDesktop){
   if(win.isMinimized?.())win.restore();
   if(!win.isVisible?.())win.showInactive();
   if(!win.widgetOnDesktop)win.moveTop?.();
 }else if(!win.isFocused?.()){
   if(!win.isVisible?.()&&!win.isMinimized?.()){win.showInactive();refresh=true;}
   if(refresh||win.widgetOnDesktop!==false)desktopOrder.desktop?.(win);
 }
 win.widgetOnDesktop=onDesktop;
}
function register(){
 const visibility=setInterval(()=>{for(const win of windows.values())placeOnDesktop(win);},180);
 visibility.unref?.();
 app.on('before-quit',()=>{freeze();clearInterval(visibility);});
 ipcMain.on?.('widget:drag',(event,phase,x,y)=>{
   if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>100000||Math.abs(y)>100000)return;
   const win=[...windows.values()].find(w=>w.webContents===event.sender);
   win?.widgetDrag(phase,x,y);
 });
 ipcMain.handle('widget:detach',(e,type,rect)=>{
   if(e.sender!==require('./mainframe').workspaceOwner()?.webContents||!types.includes(type)||!['x','y','width','height'].every(k=>Number.isFinite(rect?.[k])))return false;
   show(type,rect);return true;
 });
 ipcMain.handle('widget:control',(e,action)=>{
   const win=[...windows.values()].find(w=>w.webContents===e.sender);
   if(!win)return;
   if(action==='close'){win.widgetRemoved=true;win.close();return;}
   if(action==='pin-top'){
     const pinned=!win.isAlwaysOnTop();
     win.setAlwaysOnTop(pinned,pinned?'screen-saver':'normal');
     placeOnDesktop(win,true);
     win.widgetSave();
   }
   return {ok:true,pinned:win.isAlwaysOnTop()};
 });
 ipcMain.handle('widget:expand',(event,expanded)=>{
   const entry=[...windows].find(([,win])=>win.webContents===event.sender);
   if(!entry||typeof expanded!=='boolean')return;
   const [type,win]=entry;
   if(type!=='tasks'&&type!=='note')return;
   if(!expanded){
     if(win.widgetCompactBounds)animateBounds(win,win.widgetCompactBounds);
     for(const [other,{from,to}] of win.widgetDisplaced||[]){
       if(other.isDestroyed())continue;
       const current=other.getBounds();
       if(boundsAnimations.has(other)||(current.x===to.x&&current.y===to.y))animateBounds(other,from);
     }
     win.widgetDisplaced=null;
     win.widgetCompactBounds=null;
     win.widgetSave();
     return;
   }
   if(win.widgetCompactBounds)return;
   const compact=win.widgetCompactBounds=win.getBounds();
   const area=displayFor(compact).workArea;
   const width=Math.min(area.width,Math.max(compact.width,type==='tasks'?880:920));
   const height=Math.min(area.height,Math.max(compact.height,type==='tasks'?565:560));
   const x=Math.max(area.x,Math.min(compact.x,area.x+area.width-width));
   const y=Math.max(area.y,Math.min(compact.y,area.y+area.height-height));
   const target={x,y,width,height};
   if(!win.isAlwaysOnTop())win.widgetDisplaced=makeRoom(win,target,area);
   animateBounds(win,target);
 });
 const saved=config.load().desktopFloaters||{};
 if(Object.hasOwn(saved,'stash'))remember('stash',null);
 for(const [type,rect] of Object.entries(saved)){
   if(Number.isFinite(rect?.x)&&Number.isFinite(rect.y))show(type,rect);
 }
}
function freeze(){quitting=true;hideGrid();for(const {timer} of boundsAnimations.values())clearInterval(timer);boundsAnimations.clear();for(const win of windows.values())win.widgetSave();}
module.exports={register,freeze};
