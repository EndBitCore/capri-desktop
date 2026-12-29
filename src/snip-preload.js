'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('snip', {
  onInit: callback => ipcRenderer.on('snip:init', (_event, data) => callback(data)),
  onReveal: callback => ipcRenderer.on('snip:reveal', () => callback()),
  onLeaving: callback => ipcRenderer.on('snip:leaving', () => callback()),
  onDetached: callback => ipcRenderer.on('snip:detached', () => callback()),
  onResultVisible: callback => ipcRenderer.on('snip:result-visible', () => callback()),
  detach: height => ipcRenderer.invoke('snip:detach', height),
  expand: expanded => ipcRenderer.invoke('snip:expand', expanded),
  restart: () => ipcRenderer.send('snip:restart'),
  analyze: request => ipcRenderer.invoke('snip:analyze', request),
  cancelAnalysis: () => ipcRenderer.send('snip:cancel-analysis'),
  copy: rect => ipcRenderer.invoke('snip:copy', rect),
  copyText: text => ipcRenderer.invoke('snip:copy-text', text),
  toChat: rect => ipcRenderer.invoke('snip:chat', rect),
  openUrl: url => ipcRenderer.invoke('snip:open-url', url),
  close: () => ipcRenderer.send('snip:close'),
  closedReady: () => ipcRenderer.send('snip:closed-ready'),
});
