'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('exitScreen', {
  ready: () => ipcRenderer.send('farewell-screen:ready'),
  done: () => ipcRenderer.send('farewell-screen:done'),
  onStart: fn => ipcRenderer.on('farewell-screen:start', (_event, data) => fn(data)),
});
