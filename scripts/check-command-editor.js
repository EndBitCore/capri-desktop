'use strict';
if (process.type === 'renderer') {
  require('electron').contextBridge.exposeInMainWorld('capriCommands', {
    graphs:()=>[{id:'test',name:'Тест',enabled:true,voiceOnly:true,phrases:['открой музыку'],
      nodes:[{id:'one',kind:'message',value:'OK',next:'two'},{id:'two',kind:'message',value:'Done'}]}],
    act:async()=>({ok:true}),
  });
} else {
  const {app,BrowserWindow} = require('electron');
  const path = require('node:path');
  const assert = require('node:assert/strict');
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({show:false,webPreferences:{preload:__filename,backgroundThrottling:false}});
    await win.loadFile(path.join(__dirname,'../src/renderer/command-editor.html'));
    const graph=await win.webContents.executeJavaScript(`(async()=>{
      const q = s=>document.querySelector(s);
      const card=q('.node-card'), path=q('.conn-path'), other=document.querySelectorAll('.conn-path')[1];
      const start=path.getAttribute('d'), fixed=other.getAttribute('d'), x=card.offsetLeft;
      const emit=(el,type,x)=>el.dispatchEvent(new MouseEvent(type,{bubbles:true,clientX:x,clientY:100}));
      emit(card,'mousedown',100);
      for(let x=101;x<=160;x++)emit(window,'mousemove',x);
      emit(window,'mouseup',160);
      if(card.offsetLeft<=x || !path.isConnected || start===path.getAttribute('d') ||
        !other.isConnected || fixed!==other.getAttribute('d'))throw Error('Drag mismatch');
      q('#zoomInBtn').click();
      if(!card.isConnected || !path.isConnected)throw Error('Zoom rebuilt the graph');
      q('#undoBtn').click();
      if(q('.node-card').offsetLeft!==x)throw Error('Undo mismatch');
      q('#redoBtn').click();
      if(q('.node-card').offsetLeft<=x)throw Error('Redo mismatch');
      return toGraph(getActiveCommand());
    })()`);
    const commands=require('../src/main/command-graphs');
    for(const voice of [true,false]){
      const {input}=commands.findCommand([commands.validate(graph)],'открой музыку',voice);
      assert.equal(await commands.run(graph,input,{}),'OK\nDone');
    }
    console.log('Command editor passed drag, zoom, undo, redo and both input channels.');
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1);});
}
