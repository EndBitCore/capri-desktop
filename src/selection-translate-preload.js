'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('selectionTranslate', {
  run: () => ipcRenderer.send('selection-translate:run'),
  onError: callback => ipcRenderer.on('selection-translate:error', () => callback()),
  onBusy: callback => ipcRenderer.on('selection-translate:busy', (_event, busy) => callback(busy)),
});
