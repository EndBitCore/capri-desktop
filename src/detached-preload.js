const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('detached',(command,edge)=>ipcRenderer.send('browser:float',command,edge));
