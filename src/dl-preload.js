'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dl', {
  state: () => ipcRenderer.invoke('dl:state'),
  install: (id) => ipcRenderer.invoke('dl:install', id),
  remove: (id) => ipcRenderer.invoke('dl:remove', id),
  cancel: () => ipcRenderer.send('dl:cancel'),
  folder: () => ipcRenderer.send('dl:folder'),
  later: () => ipcRenderer.send('dl:later'),
  close: () => ipcRenderer.send('dl:close'),
  onShut: (fn) => ipcRenderer.on('dl:shut', () => fn()),
  onProgress: (fn) => ipcRenderer.on('dl:progress', (_e, p) => fn(p)),
  onChanged: (fn) => ipcRenderer.on('dl:changed', (_e, d) => fn(d)),
});
