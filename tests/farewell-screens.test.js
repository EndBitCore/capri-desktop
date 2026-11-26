'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { FarewellScreens } = require('../src/main/farewell-screens');

function fixture(bounds, timeout = 50) {
  const windows = [], ipcMain = new EventEmitter();
  class FakeWindow {
    constructor(options) {
      this.options = options; this.dead = false; this.shown = false; this.sent = [];
      this.webContents = { id: windows.length + 1, send: (channel, data) => this.sent.push({ channel, data }) };
      windows.push(this);
    }
    setIgnoreMouseEvents(value) { this.clickThrough = value; }
    setAlwaysOnTop() {}
    loadURL(url) { this.url = url; return Promise.resolve(); }
    isDestroyed() { return this.dead; }
    setBounds(bounds) { this.bounds = bounds; }
    showInactive() { this.shown = true; }
    moveTop() {}
    destroy() { this.dead = true; }
  }
  const screens = new FarewellScreens({ BrowserWindow: FakeWindow, ipcMain, displays: () => bounds.map((bounds, id) => ({ id, bounds })), timeout });
  const ready = () => windows.forEach(w => ipcMain.emit('farewell-screen:ready', { sender: w.webContents }));
  return { screens, windows, ipcMain, ready };
}
test('exit layers cover every full monitor, including negative coordinates and taskbar area', async () => {
  const bounds = [{ x: 0, y: 0, width: 1920, height: 1080 }, { x: -2560, y: -200, width: 2560, height: 1440 }];
  const f = fixture(bounds); const prepared = f.screens.prepare(); f.ready(); await prepared;
  assert.equal(f.windows.length, 2);
  for (let i = 0; i < 2; i++) {
    const { options, clickThrough } = f.windows[i];
    for (const key of ['x', 'y', 'width', 'height']) assert.equal(options[key], bounds[i][key]);
    assert.equal(options.focusable, false); assert.equal(options.show, false); assert.equal(clickThrough, true);
  }
  f.screens.dispose();
});
test('all monitors share one start time; quit waits for the last monitor and repeated calls do not replay', async () => {
  const f = fixture([{x:0,y:0,width:800,height:600},{x:800,y:0,width:800,height:600}]);
  const preparation = f.screens.prepare(); f.ready(); await preparation;
  let ended = false; const run = f.screens.run({still:false}); run.then(() => ended = true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.windows[0].sent[0].data.startAt, f.windows[1].sent[0].data.startAt);
  assert.ok(f.windows.every(w => w.shown));
  assert.equal(f.screens.run(), run);
  f.ipcMain.emit('farewell-screen:done', {sender:f.windows[0].webContents}); await new Promise(resolve => setImmediate(resolve)); assert.equal(ended,false);
  f.ipcMain.emit('farewell-screen:done', {sender:f.windows[1].webContents}); assert.equal(await run,true);
  f.screens.dispose(); assert.ok(f.windows.every(w=>w.dead));
  assert.equal(f.ipcMain.listenerCount('farewell-screen:ready'),0);
});
test('unrelated renderers cannot mark effects ready or completed', async () => {
  const f = fixture([{x:0,y:0,width:800,height:600}]);
  const preparation = f.screens.prepare(); f.ipcMain.emit('farewell-screen:ready', {sender:{id:900}});
  assert.equal(f.screens.ready.size,0);f.ready();await preparation;
  const run=f.screens.run();await new Promise(resolve => setImmediate(resolve));f.ipcMain.emit('farewell-screen:done',{sender:{id:900}});
  assert.equal(f.screens.finished.size,0);f.ipcMain.emit('farewell-screen:done',{sender:f.windows[0].webContents});await run;f.screens.dispose();
});
test('a failed effect renderer never hangs shutdown and the original effect can be used', async () => {
  const f=fixture([{x:0,y:0,width:800,height:600}],5);
  assert.equal(await f.screens.prepare(),0);assert.equal(await f.screens.run(),false);f.screens.dispose();
});
test('reduced motion is sent consistently to all screens', async () => {
  const f=fixture([{x:0,y:0,width:800,height:600}]);const preparation=f.screens.prepare();f.ready();await preparation;
  const run=f.screens.run({still:true});await new Promise(resolve => setImmediate(resolve));assert.equal(f.windows[0].sent[0].data.still,true);
  f.ipcMain.emit('farewell-screen:done',{sender:f.windows[0].webContents});await run;f.screens.dispose();
});
