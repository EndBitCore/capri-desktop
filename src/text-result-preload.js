'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('textResult', {
  onShow: callback => ipcRenderer.on('text-result:show', (_event, data) => callback(data)),
  onShut: callback => ipcRenderer.on('text-result:shut', () => callback()),
  copy: () => ipcRenderer.invoke('text-result:copy'),
  close: () => ipcRenderer.send('text-result:close'),
});
