'use strict';

// Her text panel (main/textfix.js): your selected text, her version of it as it comes, and what to do with it.
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => ipcRenderer.on(ch, (_e, d) => fn(d));
contextBridge.exposeInMainWorld('tf', {
  lang: () => ipcRenderer.invoke('tf:lang'),
  theme: () => ipcRenderer.invoke('tf:theme'),
  onTheme: on('tf:theme'),
  mode: (m) => ipcRenderer.send('tf:mode', m),
  close: () => ipcRenderer.send('tf:close'),
  copy: () => ipcRenderer.send('tf:copy'),
  copyText: (text) => ipcRenderer.send('tf:copyText', String(text || '')), // (v95) Ctrl+C on a selection
  keys: () => ipcRenderer.send('tf:keys'), // (v95) clicked: the panel takes the keyboard (Ctrl+C, Enter, Esc)
  paste: () => ipcRenderer.invoke('tf:paste'),
  onOpen: on('tf:open'),
  onShut: on('tf:shut'),
  onReading: on('tf:reading'),
  onNothing: on('tf:nothing'),
  onText: on('tf:text'),
  onStart: on('tf:start'),
  onDelta: on('tf:delta'),
  onDone: on('tf:done'),
  onError: on('tf:error'),
});
