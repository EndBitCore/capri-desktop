const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('detached',command=>ipcRenderer.send('browser:float',command));
