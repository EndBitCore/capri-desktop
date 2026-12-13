'use strict';

// Her text panel (main/textfix.js): your selected text, her version of it as it comes, and what to do with it.
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => ipcRenderer.on(ch, (_e, d) => fn(d));
contextBridge.exposeInMainWorld('tf', {
  onTheme: on('tf:theme'),
  mode: (m) => ipcRenderer.send('tf:mode', m),
  close: () => ipcRenderer.send('tf:close'),
  closed: () => ipcRenderer.send('tf:closed'),
  resize: size => ipcRenderer.send('tf:resize', size),
  copy: () => ipcRenderer.send('tf:copy'),
  focus: () => ipcRenderer.send('tf:focus'),
  readText: () => ipcRenderer.invoke('tf:readText'),
  copyText: (text) => ipcRenderer.invoke('tf:copyText', String(text || '')), // (v95) Ctrl+C on a selection
  keys: () => ipcRenderer.send('tf:keys'), // the user is selecting text inside the panel
  paste: (text) => ipcRenderer.invoke('tf:paste', text),
  onOpen: on('tf:open'),
  onShut: on('tf:shut'),
  onDraft: on('tf:draft'),
  editDraft: (mode, text, languages) => ipcRenderer.invoke('tf:editDraft', mode, text, languages),
  cancelDraft: () => ipcRenderer.send('tf:cancelDraft'),
  onText: on('tf:text'),
  onStart: on('tf:start'),
  onDelta: on('tf:delta'),
  onDone: on('tf:done'),
  onError: on('tf:error'),
  onPasteError: on('tf:pasteError'),
});
