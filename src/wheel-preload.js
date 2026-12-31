'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wheel', {
  run: id => ipcRenderer.invoke('wheel:run', id),
  convert: format => ipcRenderer.invoke('wheel:convert', format),
  hide: () => ipcRenderer.send('wheel:hide'),
  shown: ticket => ipcRenderer.send('wheel:shown', ticket),
  onOpen: callback => ipcRenderer.on('wheel:open', (_event, data) => callback(data)),
  onClose: callback => ipcRenderer.on('wheel:close', () => callback()),
});
