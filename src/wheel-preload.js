'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wheel', {
  run: id => ipcRenderer.invoke('wheel:run', id),
  convert: format => ipcRenderer.invoke('wheel:convert', format),
  setFileMode: enabled => ipcRenderer.send('wheel:file-mode', Boolean(enabled)),
  hide: () => ipcRenderer.send('wheel:hide'),
  onOpen: callback => ipcRenderer.on('wheel:open', (_event, data) => callback(data)),
  onClose: callback => ipcRenderer.on('wheel:close', () => callback()),
});
