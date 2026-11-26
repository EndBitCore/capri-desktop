'use strict';
const path=require('node:path');const {pathToFileURL}=require('node:url');const {randomUUID}=require('node:crypto');
// Test generated local HTML in a disposable renderer, without Node, network, dialogs or new windows.
async function preview(file,signal) {
 const {BrowserWindow}=require('electron');let win;let timer;let abort;let phase='создание окна';
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const result=async()=>{
  const url=pathToFileURL(path.resolve(file)).href;
  win=new BrowserWindow({width:960,height:720,show:false,webPreferences:{partition:'capri-preview-'+randomUUID(),offscreen:true,backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
  win.webContents.setAudioMuted(true);win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  const ses=win.webContents.session;ses.setPermissionRequestHandler((_wc,_permission,reply)=>reply(false));ses.setPermissionCheckHandler(()=>false);
  ses.webRequest.onBeforeRequest((details,reply)=>reply({cancel:!(details.url===url||details.url==='about:blank'||/^(?:data|blob):/.test(details.url))}));
  win.webContents.on('will-navigate',(event,target)=>{if(target!==url)event.preventDefault();});
  phase='подготовка браузера';await win.loadURL('about:blank');
  win.webContents.debugger.attach('1.3');await win.webContents.debugger.sendCommand('Page.enable');
  await win.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source:"window.__capriErrors=[];window.addEventListener('error',e=>window.__capriErrors.push(e.message));window.addEventListener('unhandledrejection',e=>window.__capriErrors.push(String(e.reason)));window.alert=()=>{};window.confirm=()=>false;window.prompt=()=>null;"});
  phase='загрузка файла';await win.loadFile(file);await wait(180);
  phase='проверка управления';
  await win.webContents.executeJavaScript("for(const b of document.querySelectorAll('button'))if(/^(?:start|play|начать|играть|старт|новая игра)/i.test(b.textContent.trim())){b.click();break;}");
  for(const key of ['Space','Right','Down']){win.webContents.sendInputEvent({type:'keyDown',keyCode:key});win.webContents.sendInputEvent({type:'keyUp',keyCode:key});await wait(100);}
  const data=await win.webContents.executeJavaScript("({title:document.title,errors:window.__capriErrors.slice(0,8),canvases:document.querySelectorAll('canvas').length,controls:document.querySelectorAll('button,input,select').length,visibleText:document.body.innerText.slice(0,400)})");
  return {ok:!data.errors.length,...data};
 };
 try {
  signal?.throwIfAborted();
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Проверка приложения: превышен лимит 12 секунд ('+phase+').')),12000);abort=()=>reject(Error('Проверка остановлена.'));signal?.addEventListener('abort',abort,{once:true});});
  return await Promise.race([result(),deadline]);
 }catch(error){return {ok:false,errors:[error.message]};}
 finally{clearTimeout(timer);if(abort)signal?.removeEventListener('abort',abort);if(win&&!win.isDestroyed())win.destroy();}
}
module.exports={preview};
