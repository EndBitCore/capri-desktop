'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),Module=require('node:module'),os=require('node:os');
test('browser close hands the existing audible page to mini-player without reloading',async()=>{
 const handlers=new Map(),mini={opened:0,hidden:0,register(c){this.controller=c;},open(){this.opened++;},hide(){this.hidden++;}},owner=new EventEmitter();owner.webContents={send(){}};owner.isDestroyed=()=>false;owner.isVisible=()=>false;owner.contentView={addChildView(){},removeChildView(){}};
 let source,created=0;
 class View{constructor(options){created++;this.options=options;source=this;this.webContents=new EventEmitter();const wc=this.webContents;wc.setZoomFactor=()=>{};wc.getZoomFactor=()=>1;wc.session={on(){},setDownloadPath(){},setProxy:async()=>{},setPermissionRequestHandler(){},setPermissionCheckHandler(){}};wc.isDestroyed=()=>false;wc.isLoading=()=>false;wc.loadURL=async url=>{wc.url=url;wc.loads=(wc.loads||0)+1;};wc.getURL=()=>wc.url;wc.getTitle=()=> 'Music';wc.isCurrentlyAudible=()=>Boolean(wc.audible);wc.isAudioMuted=()=>Boolean(wc.muted);wc.setWindowOpenHandler=()=>{};wc.executeJavaScript=async()=>({title:'Song',playing:true});wc.close=()=>{};wc.navigationHistory={canGoBack:()=>false,canGoForward:()=>false};}setBounds(rect){this.rect=rect;}setVisible(on){this.visible=on;}}
 const popups=[];
 class Popup extends EventEmitter{
   constructor(){super();this.contentView=owner.contentView;popups.push(this);}
   getContentSize(){return [800,500];}isDestroyed(){return !!this.destroyed;}
   destroy(){this.destroyed=true;}show(){}setMenu(){}loadFile(){return Promise.resolve();}
 }
 const load=Module._load;Module._load=function(name,...args){if(name==='electron')return {BrowserWindow:Popup,screen:{getCursorScreenPoint:()=>({x:100,y:100}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:1280,height:800}})},View:class{addChildView(){}setBounds(){}setBorderRadius(){}setVisible(){}},WebContentsView:View,ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},app:{getPath:()=>os.tmpdir()}};if(name==='./config')return {load:()=>({browserMiniPlayer:true,browserZoom:80})};if(name==='./music')return {sessions:async()=>[]};if(name==='./mini-player')return mini;return load.call(this,name,...args);};
 let browser;try{browser=require('../src/main/browser');browser.register({owner:()=>owner,restore:()=>{}});}finally{Module._load=load;}
 await handlers.get('browser:action')({sender:owner.webContents},'navigate',{url:'https://music.example.test'});owner.emit('hide');assert.equal(mini.opened,0);source.webContents.audible=true;owner.emit('hide');assert.equal(mini.opened,1);owner.emit('show');const before=mini.opened;await handlers.get('browser:action')({sender:owner.webContents},'suspend',{});assert.equal(mini.opened,before+1);owner.emit('hide');assert.equal(mini.opened,before+1);assert.equal(source.webContents.loads,1);assert.equal(source.visible,false);assert.match(source.options.webPreferences.preload,/browser-preload\.js$/);assert.equal(source.options.webPreferences.contextIsolation,true);assert.equal((await mini.controller.state()).title,'Song');owner.emit('show');assert.equal(mini.hidden,0);source.webContents.muted=true;owner.emit('hide');assert.equal(mini.opened,2);
 const action=(name,input)=>handlers.get('browser:action')({sender:owner.webContents},name,input);
 const original=source;
 const detached=await action('tab-detach',{id:1});
 assert.equal(detached.tabs[0].detached,true);
 assert.equal(original.webContents.loads,1);
 const returned=await action('tab-select',{id:1});
 assert.equal(returned.activeTab,1);assert.equal(returned.tabs[0].detached,false);
 assert.equal(popups[0].destroyed,true);assert.equal(original.webContents.loads,1);
 await browser.navigate('https://example.test/search?q=ray');assert.equal(source.webContents.getURL(),'https://example.test/search?q=ray');
 await assert.rejects(()=>browser.navigate('file:///C:/secret'),/HTTP|адрес|протокол|http/i);
 const tab=source;
 await browser.navigate(tab.webContents.getURL());
 assert.equal(source,tab,'Opening the same result keeps its tab and does not reload it');
 assert.equal(tab.webContents.loads,1);
 owner.emit('closed');
 delete owner.__capriBrowserListeners; // next window has its own lifecycle
 const beforeRestore=created;
 const restored=await action('restore-session',{urls:['https://music.example.test/','file:///C:/no','https://example.test/two'],active:1});
 assert.deepEqual(restored.tabs.map(t=>t.url),['https://music.example.test/','https://example.test/two']);
 assert.equal(restored.url,'https://example.test/two');
 assert.equal(created,beforeRestore+1,'only the selected tab gets a renderer');
 const selected=await action('tab-select',{id:restored.tabs[0].id});
 assert.equal(selected.url,'https://music.example.test/');
 assert.equal(created,beforeRestore+2);
 await action('tab-select',{id:restored.tabs[1].id});
 assert.equal(created,beforeRestore+2,'reselecting does not duplicate pages');
 owner.emit('closed');
 const managed=await action('restore-session',{managed:true,urls:['https://a.test/','https://b.test/'],active:1});
 assert.equal(source.webContents.loads,undefined);
 await browser.navigate('https://b.test/');
 const closed=await action('tab-close',{id:managed.tabs[0].id});
 assert.equal(closed.tabs.length,1);
 assert.equal(closed.tabs[0].url,'https://b.test/');
 assert.equal(created,beforeRestore+3,'closing a dormant tab never loads it');
});
