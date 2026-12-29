'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),{EventEmitter}=require('node:events');
test('floating widgets remember position and pinning, and load the grid only for dragging',async t=>{
 const cfg={lang:'ru'},instances=[],handlers=new Map(),app=new EventEmitter(),sender={};
 class Window extends EventEmitter{
  constructor(options){super();instances.push(this);this.options=options;this.pinned=options.alwaysOnTop;this.webContents={setWindowOpenHandler(){},send:(...args)=>this.emit('ipc',...args)};}
  setAlwaysOnTop(p){this.pinned=p;}isAlwaysOnTop(){return this.pinned;}
  getBounds(){const {x,y,width,height}=this.options;return {x,y,width,height};}
  setBounds(bounds){Object.assign(this.options,bounds);}
  isMinimized(){return !!this.minimized;}
  restore(){this.minimized=false;}
  showInactive(){this.visible=true;}hide(){this.visible=false;}isVisible(){return this.visible;}isDestroyed(){return false;}
  setIgnoreMouseEvents(value){this.clickThrough=value;}
  loadURL(url){this.url=url;this.emit('ready-to-show');return Promise.resolve();}
  destroy(){this.destroyed=true;this.visible=false;}
  close(){this.emit('close');this.emit('closed');}
 }
 const electron={BrowserWindow:Window,app,ipcMain:{on:(k,v)=>handlers.set(k,v),handle:(k,v)=>handlers.set(k,v)},screen:{getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:1280,height:800}})}};
 const load=Module._load;
 Module._load=function(name,...args){
  if(name==='electron')return electron;
  if(name==='./config')return {load:()=>cfg,save:patch=>Object.assign(cfg,patch)};
  if(name==='./window-pin')return {desktopFocused:()=>true,makeToolWindow:win=>{win.toolWindow=true;},belowWindow:(guide,widget)=>{guide.below=widget;}};
  if(name==='./mainframe')return {workspaceOwner:()=>({webContents:sender})};
  return load.call(this,name,...args);
 };
 const start=()=>{delete require.cache[require.resolve('../src/main/widget-windows')];require('../src/main/widget-windows').register();};
 try{
  start();
  const detach=handlers.get('widget:detach'),rect={x:720,y:110,width:430,height:400};
  assert.equal(detach({sender:{}},'note',rect),false);
  assert.equal(detach({sender},'note',rect),true);
  assert.match(instances[0].url,/widget=note/);
  const widget=instances[0],expand=handlers.get('widget:expand');
  assert.equal(widget.toolWindow,true);
  assert.equal(widget.options.minimizable,false);
  widget.minimized=true;widget.visible=false;widget.emit('minimize');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(widget.isMinimized(),false);
  assert.equal(widget.isVisible(),true);
  const {toggleDesktopWidgets}=require('../src/main/widget-windows');
  toggleDesktopWidgets();
  widget.emit('blur');
  await new Promise(resolve=>setTimeout(resolve,385));
  assert.equal(widget.isVisible(),false);
  toggleDesktopWidgets();
  assert.equal(widget.isVisible(),true);
  assert.deepEqual(widget.getBounds(),rect);
  assert.equal(instances.length,1);
  widget.setBounds({...rect,x:725,y:113});widget.emit('will-move',{},widget.getBounds());
  const grid=instances.find(w=>w.clickThrough);
  assert.equal(grid.visible,true);assert.equal(grid.below,widget);
  widget.emit('moved');assert.equal(grid.visible,false);
  assert.deepEqual(widget.getBounds(),{...rect,x:728,y:112});
  widget.widgetDrag('start',100,100);
  widget.widgetDrag('move',113,119);
  assert.deepEqual(widget.getBounds(),{...rect,x:744,y:128});
  widget.widgetDrag('end',113,119);
  assert.deepEqual(widget.getBounds(),{...rect,x:744,y:128});
  widget.setBounds(rect);
  expand({sender:widget.webContents},true);
  await new Promise(resolve=>setTimeout(resolve,80));
  assert.equal(widget.getBounds().width,920);
  await new Promise(resolve=>setTimeout(resolve,230));
  assert.deepEqual(widget.getBounds(),{x:360,y:110,width:920,height:560});
  expand({sender:widget.webContents},false);
  await new Promise(resolve=>setTimeout(resolve,300));
  assert.deepEqual(widget.getBounds(),rect);
  const preview=handlers.get('widget:detachPreview'),before=instances.length;
  preview({sender:{}},'move','note',rect);
  assert.equal(instances.length,before);
  preview({sender},'move','note',rect);
  const ghost=instances.at(-1);
  assert.equal(ghost.clickThrough,true);
  assert.equal(ghost.visible,true);
  assert.match(ghost.url,/widget-grid.html#note/);
  preview({sender},'move','note',{...rect,x:800});
  assert.equal(ghost.getBounds().x,800);
  assert.equal(instances.length,before+1);
  preview({sender},'hide');
  assert.ok(ghost.destroyed);
  preview({sender},'move','folder',{...rect,width:190,height:42});
  const folder=instances.at(-1);
  assert.match(folder.url,/widget-grid.html#folder/);
  assert.equal(folder.getBounds().width,285);
  assert.equal(folder.getBounds().height,42);
  preview({sender},'hide');
  assert.ok(folder.destroyed);
  t.mock.timers.enable({apis:['setTimeout']});
  widget.emit('will-move',{},widget.getBounds());
  widget.emit('moved');
  t.mock.timers.tick(15_000);
  assert.equal(grid.destroyed,true);
  widget.emit('will-move',{},widget.getBounds());
  assert.equal(instances.at(-1).visible,true);
  assert.notEqual(instances.at(-1),grid);
  widget.emit('moved');
  widget.setBounds(rect);
  handlers.get('widget:control')({sender:instances[0].webContents},'pin-top');
  app.emit('before-quit');instances[0].close();
  assert.deepEqual(cfg.desktopFloaters.note,{...rect,pinned:true});
  start();const restored=instances.findLast(w=>!w.clickThrough);
  assert.equal(restored.pinned,true);assert.deepEqual(restored.getBounds(),rect);
  handlers.get('widget:control')({sender:restored.webContents},'close');assert.deepEqual(cfg.desktopFloaters,{});
 }finally{Module._load=load;}
});
