'use strict';
const { uiLanguage } = require('./ui-language');
const {BrowserWindow,ipcMain,app,screen}=require('electron');
const path=require('node:path'),config=require('./config');
const desktopOrder=require('./window-pin');
const {resizeWindow}=require('./window-geometry');
const {fitWidgetLayout}=require('../renderer/js/widget-layout.mjs');
const {dockOffset,joinedCorners}=require('../renderer/js/widget-docking.mjs');
const windows=new Map(),types=['timer','queue','note','tasks','sys'];
let cornerTimer;
function updateCorners(){
 if(cornerTimer || quitting)return;
 cornerTimer=setTimeout(()=>{
   cornerTimer=null;
   const visible=[...windows.values()].filter(w=>w.widgetReady&&!w.isDestroyed()&&w.isVisible());
   const bounds=visible.map(w=>w.getBounds());
   visible.forEach((win,i)=>{
     const corners=joinedCorners(bounds[i],bounds);
     if(win.joinedCorners===corners)return;
     win.joinedCorners=corners;
     win.webContents.send('widget:corners',corners);
   });
 },16);
}
const minimums={timer:[360,300],queue:[260,140],note:[260,160],tasks:[436,250],sys:[300,240]};
let quitting=false, widgetsHidden=false;
// A large app window can occlude only part of a desktop widget. Let Chromium
// deliver frames during the transition, then return to idle throttling.
function wakeFrames(win){
 if(!win.webContents.setBackgroundThrottling)return;
 clearTimeout(win.widgetIdleTimer);
 win.webContents.setBackgroundThrottling(false);
 win.widgetIdleTimer=setTimeout(()=>{
   if(!win.isDestroyed())win.webContents.setBackgroundThrottling(true);
 },850);
 win.widgetIdleTimer.unref?.();
}
const GRID=8;
const displayFor=rect=>screen.getDisplayNearestPoint({x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)});
let guide=null,guideOwner=null,guideDisplay=null,guideTimer=null;
let detachGuide=null, detachTimer=null;
function hideDetachGuide(){
 clearTimeout(detachTimer);
 const ghost=detachGuide;
 if(!ghost)return;
 detachGuide=null;
 if(!ghost.isDestroyed())ghost.destroy();
}
function previewDetach(type,rect){
 if(quitting||(!types.includes(type)&&type!=='folder')||!['x','y','width','height'].every(k=>Number.isFinite(rect?.[k])&&Math.abs(rect[k])<100000))return;
 const {x,y,width,height}=widgetBounds(type,rect);
 const bounds={x,y,width,height};
 if(!detachGuide||detachGuide.isDestroyed()){
   const ghost=detachGuide=new BrowserWindow({...bounds,frame:false,transparent:true,backgroundColor:'#00000000',
     hasShadow:false,show:false,skipTaskbar:true,resizable:false,focusable:false,alwaysOnTop:true,
     webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
   ghost.setIgnoreMouseEvents(true);
   ghost.setAlwaysOnTop(true,'screen-saver');
   ghost.once('ready-to-show',()=>{if(detachGuide===ghost&&!ghost.isDestroyed())ghost.showInactive();});
   ghost.loadURL('capri://app/src/renderer/widget-grid.html#'+type).catch(()=>{if(detachGuide===ghost)hideDetachGuide();});
 }else detachGuide.setBounds(bounds);
 clearTimeout(detachTimer);
 detachTimer=setTimeout(hideDetachGuide,3500);
}
let lastPreview='',latestPlacement;
function makeRoom(win,target,area,originals=null,planOnly=false){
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
   if(to.x!==rect.x||to.y!==rect.y)displaced.set(other,{from:rect,to,last:rect});
   if(planOnly)continue;
   const current=other.getBounds();
   if(current.x!==to.x||current.y!==to.y)other.setBounds(to);
 }
 return displaced;
}

function moveNeighbours(displaced, returning, progress){
 for(const [other, movement] of displaced || []){
   if(movement.interrupted || other.isDestroyed())continue;
   const current=other.getBounds();
   if(other.isAlwaysOnTop() || current.x!==movement.last.x || current.y!==movement.last.y){
     movement.interrupted=true;
     continue;
   }
   const {from,to}=movement;
   const fraction=returning?1-progress:progress;
   const x=Math.round(from.x+(to.x-from.x)*fraction);
   const y=Math.round(from.y+(to.y-from.y)*fraction);
   if(x===current.x && y===current.y)continue;
   other.setBounds({...current,x,y});
   movement.last=other.getBounds();
 }
}

function hideGrid(){
 clearTimeout(guideTimer);
 guideOwner=null;
 lastPreview='';
 if(!guide||guide.isDestroyed())return;
 const hiddenGuide=guide;
 if(quitting){
   guide=null;
   hiddenGuide.destroy();
   return;
 }
 hiddenGuide.hide();
 guideTimer=setTimeout(()=>{
   if(guide!==hiddenGuide||guideOwner||hiddenGuide.isDestroyed())return;
   guide=null;
   hiddenGuide.destroy();
 },15_000);
 guideTimer.unref?.();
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
   const grid=guide=new BrowserWindow({...display.workArea,show:false,frame:false,transparent:true,focusable:false,
     skipTaskbar:true,resizable:false,hasShadow:false,backgroundColor:'#00000000',
     webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
   guide.setIgnoreMouseEvents(true);
   guide.once('ready-to-show',()=>{
     if(guide!==grid||!guideOwner||quitting)return;
     if(latestPlacement)previewGrid(latestPlacement.rect,latestPlacement.area);
     guide.showInactive();
     desktopOrder.belowWindow(guide,guideOwner);
   });
   guide.loadURL('capri://app/src/renderer/widget-grid.html').catch(()=>{
     if(guide!==grid||grid.isDestroyed())return;
     hideGrid();
     guide=null;
     grid.destroy();
   });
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
const isFolder = type => /^folder-[a-f0-9-]{36}$/i.test(type);
function widgetBounds(type,rect){
 const area=screen.getDisplayNearestPoint({x:Math.round(rect.x),y:Math.round(rect.y)}).workArea;
 const [minWidth,minHeight]=minimums[type] || [285,42];
 const width=Math.min(area.width,Math.max(minWidth,Math.round(rect.width||460)));
 const height=Math.min(area.height,Math.max(minHeight,Math.round(rect.height||380)));
 const x=Math.max(area.x,Math.min(area.x+area.width-width,Math.round(rect.x)));
 const y=Math.max(area.y,Math.min(area.y+area.height-height,Math.round(rect.y)));
 return {x,y,width,height,minWidth,minHeight,area};
}
function show(type,rect){
 if(!types.includes(type)&&!isFolder(type))return;
 const {x,y,width,height,minWidth,minHeight,area}=widgetBounds(type,rect);
 if(widgetsHidden)toggleDesktopWidgets();
 const old=windows.get(type);
 if(old){old.setBounds({x,y,width,height});old.widgetSave();placeOnDesktop(old,true);return;}
 const pinned=rect.pinned===true;
 const win=new BrowserWindow({x,y,width,height,minWidth:Math.min(minWidth,area.width),minHeight:Math.min(minHeight,area.height),show:false,frame:false,transparent:true,hasShadow:false,
   skipTaskbar:true,minimizable:false,resizable:true,alwaysOnTop:pinned,title:'Capri · '+type,
   webPreferences:{preload:path.join(__dirname,'../backpack-preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
 windows.set(type,win);
 if(isFolder(type))win.folderHeight=rect.folderHeight||Math.max(180,height);
 if(pinned)win.setAlwaysOnTop(true,'screen-saver');
 let timer;
 const save=()=>{if(!win.isDestroyed()&&!win.isMinimized?.())remember(type,{...(win.widgetCompactBounds||win.getBounds()),pinned:win.isAlwaysOnTop(),...(isFolder(type)?{folderHeight:win.folderHeight}:{})});};
 const changed=()=>{updateCorners();clearTimeout(timer);timer=setTimeout(save,180);};
 for(const event of ['show','hide','closed','ready-to-show'])win.on(event,updateCorners);
 let drag=null;
 function placement(rect,area){
   let x=gridCoordinate(rect.x,area.x,area.width,rect.width),y=gridCoordinate(rect.y,area.y,area.height,rect.height);
   const neighbours=[...drag.originals].filter(([other])=>other!==win&&!other.isDestroyed()).map(([,bounds])=>bounds);
   const offset=win.isAlwaysOnTop()||desktopOrder.altPressed?.()?null:dockOffset({...rect,x,y},neighbours);
   if(offset&&x+offset.x>=area.x&&x+offset.x+rect.width<=area.x+area.width&&y+offset.y>=area.y&&y+offset.y+rect.height<=area.y+area.height){x+=offset.x;y+=offset.y;}
   return {...rect,x,y};
 }
 // Show Desktop can minimize even frameless utility windows. Restore without taking focus.
 win.on('minimize',()=>setImmediate(()=>{
   if(quitting||win.isDestroyed()||win.widgetRemoved||!win.isMinimized())return;
   placeOnDesktop(win,true);
 }));
 win.on('move',changed);
 win.on('resize',changed);
 function previewMove(bounds){

   if(!drag){
     const neighbours=[...windows.values()].filter(other=>!other.isAlwaysOnTop()&&!other.isDestroyed());
     drag={originals:new Map(neighbours.map(other=>[other,other.getBounds()])),previewAt:0};
   }
   const area=displayFor(bounds).workArea;
   const target=placement(bounds,area);
   showGrid(win,target);
   if(!win.isAlwaysOnTop()&&Date.now()-drag.previewAt>=32){
     drag.previewAt=Date.now();
     makeRoom(win,target,area,drag.originals);
   }
   return target;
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
   if(win.widgetResizing)return;
   if(phase==='start'){
     pointer={x,y,rect:win.getBounds()};
   }else if(pointer&&phase==='move'){
     const rect={...pointer.rect,x:Math.round(pointer.rect.x+x-pointer.x),y:Math.round(pointer.rect.y+y-pointer.y)};
     win.setBounds(previewMove(rect));
   }else if(pointer&&phase==='end'){
     pointer=null;
     finishMove();
   }
 };
 win.once('ready-to-show',()=>{
   win.widgetReady=true;
   wakeFrames(win);
   desktopOrder.makeToolWindow?.(win);
   placeOnDesktop(win,true);
   if(win.isVisible())win.webContents.send('widget:visibility',true,config.load().motion);
   save();
 });
 win.on('blur',()=>{if(pointer){pointer=null;finishMove();}if(guideOwner===win)hideGrid();placeOnDesktop(win,true);});
 win.on('close',()=>{clearTimeout(timer);if(win.widgetRemoved)remember(type,null);else save();});
 win.on('closed',()=>{
   if(!quitting)moveNeighbours(win.widgetDisplaced,true,1);
   clearTimeout(win.widgetIdleTimer);
   clearTimeout(win.widgetHideTimer);
   if(guideOwner===win)hideGrid();
   windows.delete(type);
   if(!windows.size&&guide&&!guide.isDestroyed()){
     clearTimeout(guideTimer);
     const lastGuide=guide;
     guide=null;
     lastGuide.destroy();
   }
 });
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.loadURL('capri://app/src/renderer/new_datachip.html?widget='+encodeURIComponent(type)+'&lang='+uiLanguage()).catch(()=>win.destroy());
 win.widgetSave=save;
}
function toggleDesktopWidgets(){
 if(quitting||!windows.size)return;
 widgetsHidden=!widgetsHidden;
 hideGrid();
 for(const win of windows.values()){
   if(win.isDestroyed()||!win.widgetReady)continue;
   clearTimeout(win.widgetHideTimer);
   wakeFrames(win);
   const motion=config.load().motion;
   if(widgetsHidden){
     win.webContents.send('widget:visibility',false,motion);
     win.widgetHideTimer=setTimeout(()=>{
       if(widgetsHidden&&!win.isDestroyed())win.hide();
     },motion==='reduced'?0:335);
   }else{
     placeOnDesktop(win);
     win.webContents.send('widget:visibility',true,motion);
   }
 }
 dockWidgets();
}
function dockWidgets(){
 if(quitting||widgetsHidden||guideOwner)return;
 const group=[...windows.values()].filter(w=>w.widgetReady&&!w.isDestroyed()&&!w.widgetRemoved&&!w.isAlwaysOnTop());
 if(group.length)desktopOrder.dockWidgets?.(group);
}
function placeOnDesktop(win,refresh=false){
 if(widgetsHidden||win.widgetRemoved||win.isDestroyed()||!win.widgetReady||quitting||guideOwner===win)return;
 if(win.isMinimized?.()){
   if(process.platform==='win32'&&desktopOrder.restoreWidget)desktopOrder.restoreWidget(win);
   else win.restore();
 }
 if(!win.isVisible?.())win.showInactive();
 if(refresh)dockWidgets();
}
function register(){
 // A low frequency guard catches Windows restoring/minimizing desktop windows in
 // shell transitions. Normal placement is event driven; this need not run at 5 Hz.
 const visibility=setInterval(()=>{if(widgetsHidden||quitting||!windows.size)return;for(const win of windows.values())placeOnDesktop(win);dockWidgets();},1000);
 visibility.unref?.();
 app.on('before-quit',()=>{freeze();clearInterval(visibility);});
 ipcMain.on?.('widget:detachPreview',(event,phase,type,rect)=>{
   if(event.sender!==require('./mainframe').workspaceOwner()?.webContents)return;
   if(phase==='hide')hideDetachGuide();
   else if(phase==='move')previewDetach(type,rect);
 });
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
 function widgetPlan(event,expanded,prepare=false){
   const entry=[...windows].find(([,win])=>win.webContents===event.sender);
   if(!entry||typeof expanded!=='boolean')return;
   const [type,win]=entry;
   if(prepare)wakeFrames(win);
   const from=win.getBounds();
   if(isFolder(type)){
     const area=displayFor(from).workArea;
     const height=expanded?Math.min(area.height,win.folderHeight):42;
     if(height===from.height)return;
     return {from,to:{...from,height,y:Math.min(from.y,area.y+area.height-height)},expanded};
   }
   if(!['tasks','note'].includes(type)||expanded===Boolean(win.widgetCompactBounds))return;
   if(!expanded)return {from,to:win.widgetCompactBounds,expanded};
   const area=displayFor(from).workArea;
   const width=Math.min(area.width,Math.max(from.width,type==='tasks'?880:920));
   const height=Math.min(area.height,Math.max(from.height,type==='tasks'?565:560));
   const x=Math.max(area.x,Math.min(from.x,area.x+area.width-width));
   const y=Math.max(area.y,Math.min(from.y,area.y+area.height-height));
   return {from,to:{x,y,width,height},expanded};
 }
 ipcMain.handle('widget:plan',(event,expanded)=>widgetPlan(event,expanded,true));
 ipcMain.handle('widget:expand',(event,expanded,smooth)=>{
   const plan=widgetPlan(event,expanded);
   if(!plan)return;
   const win=[...windows.values()].find(w=>w.webContents===event.sender);
   if(win.widgetResizing)return;
   const onStep=progress=>moveNeighbours(win.widgetDisplaced,!expanded,progress);
   const resize = finish => {
     if(smooth===true){
       win.widgetResizing=true;
       return resizeWindow(win,plan.from,plan.to,210,onStep).then(()=>{
         if(!win.isDestroyed())return finish();
       }).finally(()=>{win.widgetResizing=false;});
     }
     win.setBounds(plan.to);
     onStep(1);
     return finish();
   };
   if(win.folderHeight){
     if(!expanded)win.folderHeight=plan.from.height;
     return resize(()=>{
       win.widgetSave();
       return {...plan,to:win.getBounds()};
     });
   }
   if(expanded){
     win.widgetCompactBounds=plan.from;
     if(!win.isAlwaysOnTop())win.widgetDisplaced=makeRoom(win,plan.to,displayFor(plan.from).workArea,null,true);
   }
   return resize(()=>{
     if(!expanded){
       win.widgetDisplaced=null;
       win.widgetCompactBounds=null;
       win.widgetSave();
     }
     return {...plan,to:win.getBounds()};
   });
 });
 const saved=config.load().desktopFloaters||{};
 if(Object.hasOwn(saved,'stash'))remember('stash',null);
 for(const [type,rect] of Object.entries(saved)){
   if(Number.isFinite(rect?.x)&&Number.isFinite(rect.y))show(type,rect);
 }
}
function freeze(){quitting=true;hideDetachGuide();hideGrid();for(const win of windows.values())win.widgetSave();}
function showFolder(id,rect){show('folder-'+id,rect);}
function hasVisibleFolder(){return [...windows].some(([type,win])=>isFolder(type)&&!win.isDestroyed()&&win.isVisible());}
module.exports={toggleDesktopWidgets,register,freeze,showFolder,hasVisibleFolder};
