'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktopBrowser',{
 planWorkspace:()=>ipcRenderer.invoke('browser:workspace-plan'),
 expandWorkspace:()=>ipcRenderer.invoke('browser:expand-workspace'),
 onToggleExpand:fn=>ipcRenderer.on('browser:toggle-expand',fn),
 surface: value=>ipcRenderer.send('window:surface',value),
 preference:(key,value)=>ipcRenderer.invoke('browser:preference',{key,value}),
 prepareExit:()=>ipcRenderer.invoke('browser:prepare-exit'),
 action:(action,input)=>ipcRenderer.invoke('browser:action',action,input),settings:()=>ipcRenderer.invoke('browser:settings'),window:action=>ipcRenderer.send('browser:window',action),resize:bounds=>ipcRenderer.send('browser:resize',bounds),
 onNearEdge:fn=>ipcRenderer.on('browser:near-edge',(_e,edge)=>fn(edge)),
 onShortcut:fn=>ipcRenderer.on('browser:shortcut',(_e,input)=>fn(input)),
 onTabsChanged:fn=>ipcRenderer.on('browser:tabs-changed',fn),onVisible:fn=>ipcRenderer.on('browser:visible',fn),onShut:fn=>ipcRenderer.on('browser:shut',fn),onChanged:fn=>ipcRenderer.on('browser:changed',fn),onMaximized:fn=>ipcRenderer.on('browser:maximized',(_e,on)=>fn(on))
});
