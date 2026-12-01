'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wheel', {
  run: id => ipcRenderer.invoke('wheel:run', id),
  hide: () => ipcRenderer.send('wheel:hide'),
  onOpen: callback => ipcRenderer.on('wheel:open', (_event, data) => callback(data)),
});
