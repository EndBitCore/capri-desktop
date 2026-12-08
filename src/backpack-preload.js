'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('chip', {
  state: () => ipcRenderer.invoke('backpack:state'),
  action: (name, input) => ipcRenderer.invoke('backpack:action', name, input),
  add: input => ipcRenderer.invoke('backpack:add', input),
  drag: input => ipcRenderer.send('backpack:drag', input),
  finishDrag: result => ipcRenderer.send('backpack:dragFinish', result),
  pickFiles: () => ipcRenderer.invoke('backpack:pickFiles'),
  pickFolder: () => ipcRenderer.invoke('backpack:pickFiles', true),
  preview: id => ipcRenderer.invoke('backpack:mediaPreview', id),
  pathForFile: file => webUtils.getPathForFile(file),
  onChanged: callback => ipcRenderer.on('backpack:changed', () => callback()),
  onError: callback => ipcRenderer.on('backpack:error', (_event, error) => callback(error)),
  onDragDone: callback => ipcRenderer.on('backpack:dragDone', (_event, effect) => callback(effect)),
  onUndoReady: callback => ipcRenderer.on('backpack:undoReady', (_event, payload) => callback(payload)),
  close: () => ipcRenderer.send('backpack:window', 'close'),
  windowControl: action => ipcRenderer.invoke('backpack:windowControl', action),
  toggle: () => ipcRenderer.invoke('backpack:toggle'),
  minimize: () => ipcRenderer.send('backpack:window', 'minimize'),
  maximize: () => ipcRenderer.send('backpack:window', 'maximize'),
  resize: size => ipcRenderer.send('backpack:resize', size),
});
