'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('player',{
 surface: value=>ipcRenderer.send('window:surface',value),settings:()=>ipcRenderer.invoke('mini-player:state'),action:(name,value)=>ipcRenderer.invoke('mini-player:action',name,value),window:action=>ipcRenderer.send('mini-player:window',action),onHidden:fn=>ipcRenderer.on('mini-player:hidden',fn),onState:fn=>ipcRenderer.on('mini-player:state',(_e,state)=>fn(state)),onVisible:fn=>ipcRenderer.on('mini-player:visible',fn),onShut:fn=>ipcRenderer.on('mini-player:shut',fn),onChanged:fn=>ipcRenderer.on('mini-player:changed',fn),onError:fn=>ipcRenderer.on('mini-player:error',(_e,message)=>fn(message))});
