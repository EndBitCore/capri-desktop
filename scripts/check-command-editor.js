'use strict';
if (process.type === 'renderer') {
  const preset = {id:'test',name:'Тест',enabled:true,voiceOnly:true,phrases:['открой музыку'],
    nodes:[{id:'one',kind:'message',value:'OK',next:'two'},{id:'two',kind:'message',value:'Done'}]};
  let graphs = [preset];
  require('electron').contextBridge.exposeInMainWorld('capriCommands', {
    graphs:()=>graphs,
    act:async(name,id)=>{
      if(name==='commandGraphDelete') graphs=graphs.filter(g=>g.id!==id);
      if(name==='commandGraphRestore') graphs=[preset];
      return {ok:true};
    },
  });
} else {
  const {app,BrowserWindow} = require('electron');
  const path = require('node:path');
  const assert = require('node:assert/strict');
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({show:false,webPreferences:{preload:__filename,backgroundThrottling:false}});
    await win.loadFile(path.join(__dirname,'../src/renderer/command-editor.html'));
    for (const width of [1005, 750, 570]) {
      win.setContentSize(width, 600);
      await new Promise(resolve => setTimeout(resolve, 350));
      const clipped = await win.webContents.executeJavaScript(`(() => {
        const dock = document.querySelector('.floating-dock');
        return [...document.querySelectorAll('.stage-top button,.floating-dock button,.sidebar-top button')]
          .filter(button => {
            const r = button.getBoundingClientRect();
            return !r.width || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight;
          }).map(button => button.id).concat(dock.scrollWidth > dock.clientWidth ? ['dock'] : []);
      })()`);
      if (process.env.CAPRI_EDITOR_PREVIEW) {
        const image = await win.webContents.capturePage(undefined, {stayHidden:true});
        require('node:fs').writeFileSync(path.join(process.env.CAPRI_EDITOR_PREVIEW, 'editor-' + width + '.png'), image.toPNG());
      }
      assert.deepEqual(clipped, [], 'Clipped controls at ' + width + ': ' + clipped);
    }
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
    await win.webContents.executeJavaScript(`(async()=>{
      const q = selector => document.querySelector(selector);
      q('#deleteCmdBtn').click();
      q('#modalActions button:last-child').click();
      await pending;
      if(q('.cmd-item') || q('.node-card')) throw Error('Delete failed');
      q('#restoreCommandsBtn').click();
      q('#modalActions button:last-child').click();
      await pending;
      if(!q('.cmd-item') || !q('.node-card') || q('#cmdTitleInput').value!=='Тест') throw Error('Restore failed');
    })()`);
    console.log('Command editor passed drag, zoom, undo, redo, both input channels and preset restoration.');
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1);});
}
