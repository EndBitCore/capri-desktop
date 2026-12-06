'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('explorer',{
 captureExit:()=>ipcRenderer.invoke('explorer:capture-exit'),
 preview:file=>ipcRenderer.invoke('preview:toggle',file),
 state:()=>ipcRenderer.invoke('explorer:state'),list:(folder,options)=>ipcRenderer.invoke('explorer:list',folder,options),action:request=>ipcRenderer.invoke('explorer:action',request),
 indexSearch:(q,scope,refresh=false,options={})=>ipcRenderer.invoke('files:indexSearch',q,scope,refresh,options),programsScan:(folder,refresh=false)=>ipcRenderer.invoke('programs:scan',folder,refresh),
 programsList:()=>ipcRenderer.invoke('programs:list'),programsRemove:id=>ipcRenderer.invoke('programs:remove',id),programsFolder:id=>ipcRenderer.invoke('programs:folder',id),
 window:action=>ipcRenderer.send('explorer:window',action),resize:bounds=>ipcRenderer.send('explorer:resize',bounds),pathForFile:file=>webUtils.getPathForFile(file),
 onPreviewStep:fn=>ipcRenderer.on('explorer:preview-step',(_e,direction)=>fn(direction)),
 onRefresh:fn=>ipcRenderer.on('explorer:refresh',fn),
 onVisible:fn=>ipcRenderer.on('explorer:visible',fn),onShut:fn=>ipcRenderer.on('explorer:shut',fn),onChanged:fn=>ipcRenderer.on('explorer:changed',fn),onMaximized:fn=>ipcRenderer.on('explorer:maximized',(_e,on)=>fn(on))
});
