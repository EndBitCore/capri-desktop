'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

// ready-to-show can precede evaluation of the desktop module.
let lastVisibility;
ipcRenderer.on('backpack:visibility', (_event, ...args) => { lastVisibility = args; });
let lastWidgetVisibility;
ipcRenderer.on('widget:visibility', (_event, ...args) => { lastWidgetVisibility = args; });

contextBridge.exposeInMainWorld('chip', {
  onWidgetCorners:callback=>ipcRenderer.on('widget:corners',(_event,corners)=>callback(corners)),
  onWidgetVisibility: callback => {
    ipcRenderer.on('widget:visibility', (_event, ...args) => callback(...args));
    if (lastWidgetVisibility) callback(...lastWidgetVisibility);
  },
  widgetDrag:(phase,x,y)=>ipcRenderer.send('widget:drag',phase,x,y),
  widgetControl:action=>ipcRenderer.invoke('widget:control',action),
  widgetPlan:expanded=>ipcRenderer.invoke('widget:plan',expanded),
  widgetExpand:(expanded,smooth)=>ipcRenderer.invoke('widget:expand',expanded,smooth),
  onResizeFrame: callback => ipcRenderer.on('window:resize-frame', (_event, frame) =>
    callback(frame, () => ipcRenderer.send('window:resize-frame-ready', frame.id))),
  notes: (command, input) => ipcRenderer.invoke('backpack:notes', command, input),
  onNotesChanged: callback => ipcRenderer.on('notes:changed', () => callback()),
  state: () => ipcRenderer.invoke('backpack:state'),
  diskUsage: () => ipcRenderer.invoke('backpack:diskUsage'),
  systemUsage: () => ipcRenderer.invoke('backpack:systemUsage'),
  timer: (command, input) => ipcRenderer.invoke('backpack:timer', command, input),
  action: (name, input) => ipcRenderer.invoke('backpack:action', name, input),
  add: input => ipcRenderer.invoke('backpack:add', input),
  drag: input => ipcRenderer.send('backpack:drag', input),
  finishDrag: result => ipcRenderer.send('backpack:dragFinish', result),
  pickFiles: () => ipcRenderer.invoke('backpack:pickFiles'),
  pickFolder: () => ipcRenderer.invoke('backpack:pickFiles', true),
  preview: id => ipcRenderer.invoke('backpack:mediaPreview', id),
  pathForFile: file => webUtils.getPathForFile(file),
  onChanged: callback => ipcRenderer.on('backpack:changed', () => callback()),
  onVisibility: callback => {
    ipcRenderer.on('backpack:visibility', (_event, ...args) => callback(...args));
    if (lastVisibility) callback(...lastVisibility);
  },
  onError: callback => ipcRenderer.on('backpack:error', (_event, error) => callback(error)),
  onDragDone: callback => ipcRenderer.on('backpack:dragDone', (_event, effect) => callback(effect)),
  onUndoReady: callback => ipcRenderer.on('backpack:undoReady', (_event, payload) => callback(payload)),
  close: () => ipcRenderer.send('backpack:window', 'close'),
  windowControl: action => ipcRenderer.invoke('backpack:windowControl', action),
  toggle: () => ipcRenderer.invoke('backpack:toggle'),
  minimize: () => ipcRenderer.send('backpack:window', 'minimize'),
  maximize: () => ipcRenderer.send('backpack:window', 'maximize'),
  resize: size => ipcRenderer.send('backpack:resize', size),
});
