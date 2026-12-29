'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const channel=name=>(process.argv.includes('--capri-island')?'island:':'mini-player:')+name;
contextBridge.exposeInMainWorld('player',{
 onResetAudio:fn=>ipcRenderer.on('mini-player:reset-audio',fn),
 quick:(name,value)=>ipcRenderer.invoke('radio:quick',name,value),
 screenshot:()=>ipcRenderer.invoke(channel('screen')),
 chat:(text,paths)=>ipcRenderer.invoke('mf:chatSend',text,paths),
 onChat:fn=>ipcRenderer.on('mini-player:chat',(_event,data)=>fn(data)),
 surface: value=>ipcRenderer.send('window:surface',value),settings:()=>ipcRenderer.invoke(channel('state')),action:(name,value,target)=>ipcRenderer.invoke(channel('action'),name,value,target),window:action=>ipcRenderer.send(channel('window'),action),onHidden:fn=>ipcRenderer.on('mini-player:hidden',fn),onState:fn=>ipcRenderer.on('mini-player:state',(_e,state)=>fn(state)),onVisible:fn=>ipcRenderer.on('mini-player:visible',fn),onShut:fn=>ipcRenderer.on('mini-player:shut',(_event,options)=>fn(options)),onChanged:fn=>ipcRenderer.on('mini-player:changed',fn),onError:fn=>ipcRenderer.on('mini-player:error',(_e,message)=>fn(message))});
