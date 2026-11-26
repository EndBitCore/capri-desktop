'use strict';
const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('handoff',{ready:()=>ipcRenderer.send('handoff:ready'),impact:()=>ipcRenderer.send('handoff:impact'),done:()=>ipcRenderer.send('handoff:done'),onRun:fn=>ipcRenderer.on('handoff:run',fn)});
