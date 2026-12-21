'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),Module=require('node:module');
test('compact player morphs from settings and captures only the selected tab without muting it',async()=>{
 const cfg={motion:'full'},handlers=new Map(),ipc=new EventEmitter();ipc.handle=(name,fn)=>handlers.set(name,fn);const instances=[];
 class Window extends EventEmitter{constructor(options){super();this.options=options;this.bounds=options;this.webContents=new EventEmitter();this.messages=[];this.webContents.mainFrame={};this.webContents.send=(...args)=>this.messages.push(args);this.webContents.executeJavaScript=async()=>{};this.webContents.session={setDisplayMediaRequestHandler:fn=>this.capture=fn,setPermissionCheckHandler:fn=>this.permissionCheck=fn,setPermissionRequestHandler:fn=>this.permissionRequest=fn};this.webContents.setWindowOpenHandler=()=>{};instances.push(this);}isDestroyed(){return false;}isVisible(){return Boolean(this.shown);}getBounds(){return this.bounds;}setMenu(){}setResizable(){}setMaximumSize(){}setMinimumSize(){}setContentProtection(on){this.protected=on;}setAlwaysOnTop(on,level){this.level=level;}loadURL(){}loadFile(){return Promise.resolve();}setBounds(bounds){this.bounds=bounds;}setIgnoreMouseEvents(on){this.ignore=on;}showInactive(){this.shown=true;}hide(){this.shown=false;}}
 const application=new EventEmitter(),load=Module._load;Module._load=function(name,...args){if(name==='electron')return {app:application,BrowserWindow:Window,ipcMain:ipc,screen:{getCursorScreenPoint:()=>({x:0,y:0}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:1920,height:1080}})},systemPreferences:{getAnimationSettings:()=>({prefersReducedMotion:false})}};if(name==='./config')return {load:()=>cfg};return load.call(this,name,...args);};
 let player;try{player=require('../src/main/mini-player');}finally{Module._load=load;}
 const source={isDestroyed:()=>false};player.register({state:async()=>({title:'Track'}),control:async()=>{},sourceFrame:()=>source,restore:()=>{}});player.open({from:{x:0,y:0,width:980,height:820}});const win=instances[0];assert.equal(win.options.width,390);assert.equal(win.options.height,200);assert.equal(win.options.resizable,false);assert.equal(win.options.maximizable,false);assert.equal(win.options.fullscreenable,false);assert.equal(win.options.transparent,true);
 ipc.emit('mini-player:window',{sender:win.webContents},'ready');assert.equal(win.bounds.width,390);await new Promise(r=>setTimeout(r,480));assert.equal(win.bounds.width,390);assert.equal(win.bounds.height,200);assert.equal(win.ignore,false);
 let streams;win.capture({frame:{}},value=>streams=value);assert.equal(streams,null);win.capture({frame:win.webContents.mainFrame},value=>streams=value);assert.equal(streams.audio,source);assert.equal(streams.enableLocalEcho,true);assert.notEqual(streams.audio,'loopback');
 assert.equal(win.permissionCheck({},'media'),false);ipc.emit('mini-player:window',{sender:win.webContents},'closed');assert.equal(win.shown,false);assert(win.messages.some(([name])=>name==='mini-player:hidden'));cfg.miniPlayerView='island';player.changed();
 assert.equal(win.protected,true);assert.equal(win.level,'floating');
 assert.deepEqual(win.bounds,{width:212,height:38,x:854,y:0});
 const capture=()=>win.capture({frame:win.webContents.mainFrame},value=>streams=value);
 capture();assert.equal(streams,null);
 ipc.emit('mini-player:window',{sender:win.webContents},'expand');
 capture();assert.equal(streams.audio,source);
 assert.deepEqual(win.bounds,{width:432,height:458,x:744,y:0});
 ipc.emit('mini-player:window',{sender:win.webContents},'collapse');
 assert.equal(win.messages.at(-1)[0],'mini-player:reset-audio');
 capture();assert.equal(streams,null);
 assert.equal(win.bounds.height,38);
 await assert.rejects(handlers.get('mini-player:screen')({sender:{}}));
 cfg.miniPlayerView='normal';player.changed();assert.equal(win.protected,false);assert.equal(win.bounds.height,200);
 cfg.miniPlayerView='both';player.changed();
 const dock=instances[1];
 ipc.emit('island:window',{sender:dock.webContents},'ready');
 assert.equal(dock.shown,true);
 assert.equal(player.islandOwner(),dock);
 player.hide();assert.equal(dock.shown,true);
 assert.equal(dock.protected,true);
 cfg.miniPlayerView='normal';player.changed();assert.equal(dock.shown,false);
 // Farewell closes both player surfaces and late media/settings callbacks cannot reopen them.
 for(const surface of [win,dock])surface.destroy=function(){this.destroyed=true;this.shown=false;this.emit('closed');};
 player.shutdown();
 assert.equal(win.destroyed,true);assert.equal(dock.destroyed,true);
 assert.equal(player.requested(),false);
 player.open({manual:true});cfg.miniPlayerView='both';player.changed();
 assert.equal(instances.length,2);
 assert.equal(win.shown,false);assert.equal(dock.shown,false);
 application.emit('before-quit');
});
