'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

test('links and new-tab requests follow the current browser preference', async () => {
  let enabled = false;
  const imageController = new AbortController();
  const external = [], internal = [], app = new EventEmitter();
  let mockWindow = true;
  let nativeWindows = 0;
  class BrowserWindow extends EventEmitter {
    constructor(){super();nativeWindows++;this.webContents={send(){}};}
    setMenu(){}
    isDestroyed(){return false;}
    loadFile(){return Promise.resolve();}
  }
  const load = Module._load;
  Module._load = function(name, ...args) {
    if(name === 'electron')return { app, shell: { openExternal: async url => external.push(url) }, BrowserWindow,
      screen:{getCursorScreenPoint:()=>({x:0,y:0}),getDisplayNearestPoint:()=>({workArea:{width:1920,height:1080}})} };
    if(name === './config')return { load: () => ({browserOnlySearch: enabled}) };
    if(name === './browser-window' && mockWindow)return { navigate: async url => { internal.push(url);return url; } };
    return load.call(this,name,...args);
  };
  try {
    const routing = require('../src/main/browser-routing');
    await routing.open('https://example.com/song');
    assert.deepEqual(external,['https://example.com/song']);
    assert.equal(internal.length,0);
    assert.equal(nativeWindows,0);
    mockWindow=false;
    const windowService = require('../src/main/browser-window');
    await windowService.open();
    assert.equal(nativeWindows,1,'The dedicated Capri browser button opens its own window even when automatic routing uses the system browser');
    assert.equal(external.length,1);
    mockWindow=true;
    const externalImage = require('../src/main/external-image-search');
    const result = await externalImage.open(Buffer.from('current crop'),{signal:imageController.signal});
    assert.equal(result.external,true);
    const uploadPage = await fetch(external.at(-1));
    const html = await uploadPage.text();
    assert.match(html,/lens\.google\.com\/v3\/upload/);
    assert.ok(html.includes(Buffer.from('current crop').toString('base64')));
    external.pop();
    enabled = true;
    await routing.open('https://example.com/search?q=track');
    assert.deepEqual(internal,['https://example.com/search?q=track']);
    assert.equal(external.length,1);
    routing.register();
    const contents = new EventEmitter();
    let popup;
    contents.getURL = () => 'capri://app/chat.html';
    contents.setWindowOpenHandler = handler => { popup = handler; };
    app.emit('web-contents-created',{},contents);
    enabled = false;
    assert.deepEqual(popup({url:'https://example.com/middle-click'}),{action:'deny'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(external.at(-1),'https://example.com/middle-click');
    enabled = true;
    let prevented = false;
    contents.emit('will-navigate',{preventDefault(){prevented=true;}},'https://example.com/source');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(prevented,true);
    assert.equal(internal.at(-1),'https://example.com/source');
    await assert.rejects(routing.open('file:///C:/test'),/HTTP/);
    const controller = new AbortController();controller.abort();
    await assert.rejects(routing.open('https://example.com',{signal:controller.signal}),{name:'AbortError'});
  } finally { imageController.abort();Module._load = load; }
});
