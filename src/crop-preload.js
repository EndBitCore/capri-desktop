'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('crop', {
  onImage: (fn) => ipcRenderer.on('crop:image', (_event, image) => fn(image)),
  reply: (rect) => ipcRenderer.send('crop:reply', rect),
});
