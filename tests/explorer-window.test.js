'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),Module=require('node:module'),os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const handlers=new Map(),ipc=new EventEmitter(),application=new EventEmitter(),instances=[];
ipc.handle=(name,fn)=>handlers.set(name,fn);
class Window extends EventEmitter{constructor(options){super();this.options=options;this.webContents=new EventEmitter();this.sent=[];this.webContents.send=(...args)=>this.sent.push(args);instances.push(this);}isDestroyed(){return Boolean(this.dead);}setMenu(){}loadURL(url){this.url=url;}show(){this.shown=true;}hide(){this.shown=false;}focus(){}destroy(){this.dead=true;this.emit('closed');}isMaximized(){return false;}getSize(){return [1000,700];}}
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'capri-window-')),load=Module._load;
Module._load=function(name,...args){if(name==='electron')return {app:Object.assign(application,{getPath:()=>directory}),BrowserWindow:Window,ipcMain:ipc,screen:{getCursorScreenPoint:()=>({x:0,y:0}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:1920,height:1080}})},dialog:{},shell:{},clipboard:{}};return load.call(this,name,...args);};
const explorer=require('../src/main/explorer-window');Module._load=load;
test('magnifier window route is reusable, sender-guarded and closes with a netrunner handshake',async()=>{
 explorer.register();await handlers.get('explorer:open')();const win=instances[0];assert.match(new URL(win.url).pathname,/explorer\.html$/);assert.equal(new URL(win.url).searchParams.get('lang'),'ru');assert.equal(win.options.webPreferences.sandbox,true);assert.equal(win.options.webPreferences.nodeIntegration,false);assert.equal(win.shown,undefined);
 assert.throws(()=>handlers.get('explorer:list')({sender:{}},directory),/проводник/);
 ipc.emit('explorer:window',{sender:win.webContents},'ready');await new Promise(resolve=>setImmediate(resolve));assert.equal(win.shown,true);assert(win.sent.some(([name])=>name==='explorer:visible'));
 explorer.open();assert.equal(instances.length,1);explorer.changed();assert(win.sent.some(([name])=>name==='explorer:changed'));
 let prevented=false;win.emit('close',{preventDefault(){prevented=true;}});assert(prevented);assert(win.sent.some(([name])=>name==='explorer:shut'));
 ipc.emit('explorer:window',{sender:win.webContents},'close');assert.equal(win.shown,false);await new Promise(resolve=>setImmediate(resolve));assert.equal(explorer.owner(),null);
});
