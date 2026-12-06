'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('snip', {
  onInit: callback => ipcRenderer.on('snip:init', (_event, data) => callback(data)),
  onReveal: callback => ipcRenderer.on('snip:reveal', () => callback()),
  onLeaving: callback => ipcRenderer.on('snip:leaving', () => callback()),
  analyze: request => ipcRenderer.invoke('snip:analyze', request),
  cancelAnalysis: () => ipcRenderer.send('snip:cancel-analysis'),
  copy: rect => ipcRenderer.invoke('snip:copy', rect),
  copyText: text => ipcRenderer.invoke('snip:copy-text', text),
  toChat: rect => ipcRenderer.invoke('snip:chat', rect),
  openUrl: url => ipcRenderer.invoke('mf:openUrl', url),
  close: () => ipcRenderer.send('snip:close'),
});
