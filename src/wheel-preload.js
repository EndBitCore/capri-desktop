'use strict';

// The converter's wheel (main/wheel.js): what was dropped on it, the formats for it, the conversion's progress.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (ch) => (fn) => ipcRenderer.on(ch, (_e, d) => fn(d));
contextBridge.exposeInMainWorld('wheel', {
  pathOf: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  targets: (q) => ipcRenderer.invoke('wheel:targets', q),
  run: (job) => ipcRenderer.invoke('wheel:run', job),
  hide: () => ipcRenderer.send('wheel:hide'),
  onOpen: on('wheel:open'),
  onUp: on('wheel:up'),
  onFlip: on('wheel:flip'),
  onPage: on('wheel:page'),
  onProgress: on('wheel:progress'),
  onExpanded: on('wheel:expanded'),
  onPreview: on('wheel:preview'),
});
