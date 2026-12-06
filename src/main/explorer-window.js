'use strict';
const {app,BrowserWindow,ipcMain,dialog,shell,screen,clipboard}=require('electron');
const path=require('node:path'),service=require('./explorer-service'),config=require('./config'),{resolveTheme,themeBg}=require('./themes');
let win=null,clip=null,closing=false,closeTimer=null,watcher=null,watchTimer=null,watched='',from=null,transitionSerial=0;
function watchFolder(folder){if(folder===watched)return;watcher?.close();watcher=null;watched=folder;if(!folder)return;try{watcher=require('node:fs').watch(folder,{persistent:false},()=>{clearTimeout(watchTimer);watchTimer=setTimeout(()=>owner()?.webContents.send('explorer:refresh'),250);});watcher.on('error',()=>{});}catch{}}
function owner(){return win&&!win.isDestroyed()?win:null;}
function register(){
 app.on('before-quit',()=>{closing=true;clearTimeout(closeTimer);});
 const guard=event=>{if(event.sender!==owner()?.webContents)throw Error('Откройте проводник Capri.');};
 ipcMain.handle('explorer:open',()=>{open();return true;});
 ipcMain.handle('explorer:capture-exit',async event=>{guard(event);try{return (await win.webContents.capturePage()).toDataURL();}catch{return '';}});
 ipcMain.handle('explorer:state',event=>{guard(event);const c=config.load();return {theme:resolveTheme(c.theme),fps:c.fps,motion:c.motion,lang:c.lang,muted:c.muted,volume:c.muted?0:(c.sfxVol??70)/100,maximized:Boolean(win?.isMaximized?.())};});
 ipcMain.handle('explorer:list',(event,folder,options)=>{guard(event);const result=service.list(folder,options);if(options?.watch)watchFolder(service.absolute(folder));return result;});
 ipcMain.handle('explorer:action',async(event,request)=>{
  guard(event);try{
   const {action,files=[],folder,name,type}=request||{};
   if(!Array.isArray(files)||files.length>1000)throw Error('Выберите не более 1000 объектов за одну операцию.');
   if(action==='archive-list')return {ok:true,...await require('./archive-tools').list(service.absolute(files[0]),request.password)};
   if(action==='archive-preview'){const preview=await require('./archive-tools').preview(service.absolute(files[0]),request.member,request.password);return require('./preview-window').open(preview.file,preview.dispose);}
   if(action==='archive-extract'){const chosen=await dialog.showOpenDialog(win,{title:'Куда распаковать архив',defaultPath:folder||path.dirname(files[0]),properties:['openDirectory','createDirectory']});if(chosen.canceled)return {ok:false,cancelled:true};return await require('./archive-tools').extract(service.absolute(files[0]),chosen.filePaths[0],request.members,request.password);}
   if(action==='archive-create'){const format=request.format==='7z'?'7z':'zip';const chosen=await dialog.showSaveDialog(win,{title:'Создать архив',defaultPath:path.join(folder||path.dirname(files[0]),(name||'Архив')+'.'+format),filters:[{name:format.toUpperCase(),extensions:[format]}]});if(chosen.canceled)return {ok:false,cancelled:true};return require('./archive-tools').create(files.map(service.absolute),chosen.filePath,format);}
   if(action==='clipboard'){if(!files.length)throw Error('Не выбраны файлы.');clip={files:files.map(service.mutable),move:request.move===true};await require('./file-clipboard').write(clip.files,clip.move);return {ok:true,count:clip.files.length,move:clip.move};}
   if(action==='paste'){const native=await require('./file-clipboard').read();if(native!==undefined)clip=native;if(!clip?.files.length)throw Error('Буфер файлов пуст.');if(clip.files.length>1000)throw Error('Вставляйте не более 1000 объектов за одну операцию.');const result=await service.transfer(clip.files,folder,{move:clip.move});if(result.ok&&clip.move)clip=null;return result;}
   if(action==='transfer')return service.transfer(files,folder,{move:request.move===true});
   if(action==='rename')return service.rename(files[0],name);
   if(action==='create')return service.create(folder,name,type);
   if(action==='properties')return {ok:true,properties:await service.properties(files[0])};
   if(action==='copy-path'){clipboard.writeText(files.join('\r\n'));return {ok:true};}
   if(action==='open'){const error=await shell.openPath(service.absolute(files[0]));return {ok:!error,error};}
   if(action==='reveal'){shell.showItemInFolder(service.absolute(files[0]));return {ok:true};}
   if(action==='trash'){
    if(!files.length)return {ok:false};const answer=await dialog.showMessageBox(win,{type:'warning',buttons:['Отмена','В корзину'],defaultId:0,cancelId:0,title:'Перемещение в корзину',message:`Переместить в корзину: ${files.length} объектов?`,detail:files.slice(0,12).join('\n')});if(answer.response!==1)return {ok:false,cancelled:true};
    const completed=[],closed=[];for(const file of files){try{const result=await require('./unlock').remove(service.mutable(file),{trash:f=>shell.trashItem(f)});completed.push(file);closed.push(...result.killed);}catch(error){return {ok:false,error:error.message,completed,closed};}}return {ok:true,completed,closed:[...new Set(closed)]};
   }
   throw Error('Неизвестная операция.');
  }catch(error){return {ok:false,error:error.message};}
 });
 ipcMain.on('explorer:resize',(event,bounds)=>{guard(event);if(!win||win.isDestroyed()||win.isMaximized()||!bounds||typeof bounds!=='object')return;const area=screen.getDisplayMatching(win.getBounds()).workArea;const cur=win.getBounds();const minW=680,minH=480;const x=Number.isFinite(bounds.x)?bounds.x:cur.x;const y=Number.isFinite(bounds.y)?bounds.y:cur.y;const w=Number.isFinite(bounds.width)?bounds.width:cur.width;const h=Number.isFinite(bounds.height)?bounds.height:cur.height;const clampedW=Math.max(minW,Math.min(Math.round(w),area.width));const clampedH=Math.max(minH,Math.min(Math.round(h),area.height));const clampedX=Math.max(area.x,Math.min(Math.round(x),area.x+area.width-clampedW));const clampedY=Math.max(area.y,Math.min(Math.round(y),area.y+area.height-clampedH));win.setBounds({x:clampedX,y:clampedY,width:clampedW,height:clampedH});});
 ipcMain.on('explorer:window',(event,action)=>{guard(event);if(action==='ready'){win.show();win.focus();win.webContents.send('explorer:visible');}if(action==='unwatch')watchFolder('');if(action==='minimize')win.minimize();if(action==='maximize')win.isMaximized()?win.unmaximize():win.maximize();if(action==='close'){clearTimeout(closeTimer);const current=win;if(current&&!current.isDestroyed()){current.hide();current.destroy();}}});
}
function open(){if(owner()){++transitionSerial;clearTimeout(closeTimer);closing=false;win.show();win.focus();win.webContents.send('explorer:visible');return;}
 const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
 const saved=config.load().explorerSize||{},width=Math.min(Math.max(680,Number(saved.width)||1240),area.width-24),height=Math.min(Math.max(480,Number(saved.height)||850),area.height-24);
 win=new BrowserWindow({width,height,x:Math.round(area.x+(area.width-width)/2),y:Math.round(area.y+(area.height-height)/2),minWidth:680,minHeight:480,frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,resizable:true,show:false,title:'Capri · Проводник',webPreferences:{autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'..','explorer-preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.setMenu(null);closing=false;
 for(const name of ['maximize','unmaximize'])win.on(name,()=>win.webContents.send('explorer:maximized',win.isMaximized()));
 let resizeTimer;win.on('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(owner()&&!win.isMaximized()){const [width,height]=win.getSize();config.save({explorerSize:{width,height}});}},400);});
 win.on('close',event=>{if(closing)return;event.preventDefault();closing=true;win.webContents.send('explorer:shut');const current=win;closeTimer=setTimeout(()=>{if(!current.isDestroyed())current.destroy();},1500);});
 win.on('closed',()=>{clearTimeout(resizeTimer);clearTimeout(closeTimer);clearTimeout(watchTimer);watchFolder('');win=null;closing=false;});win.loadURL('capri://app/src/renderer/explorer.html');
}
function changed(){require('./preview-window').changed();owner()?.webContents.send('explorer:changed');}
module.exports={register,open,changed,owner};
