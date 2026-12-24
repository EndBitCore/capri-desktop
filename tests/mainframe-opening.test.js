'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

test('settings wait for the renderer on first open and reopen immediately while cached', () => {
  const source = fs.readFileSync(require.resolve('../src/main/mainframe'), 'utf8');
  const opening = source.slice(source.indexOf('function open(page'), source.indexOf('/** A download'));
  const sent = [];
  const timers = new Set();
  let window;
  const ipcMain = new EventEmitter();
  class BrowserWindow extends EventEmitter {
    constructor(bounds) {
      super();
      window = this;
      this.webContents = { send: (...args) => sent.push(args) };
      this.visible = false;
      this.bounds = bounds;
    }
    setMenu() {}
    loadURL() {}
    isDestroyed() { return false; }
    isMinimized() { return false; }
    isVisible() { return this.visible; }
    show() { this.visible = true; }
    focus() {}
  }
  const context = {
    BrowserWindow, ipcMain, path: require('node:path'), __dirname, W: 980, H: 720,
    win: null, goto: null, currentPage: 'main', rendererReady: null, closeVersion: 0, closing: false,
    hide() { window.visible = false; context.closing = true; },
    initialBounds: () => ({x:40,y:60,width:980,height:720}),
    clearTimeout(timer) { timers.delete(timer); },
    setTimeout(callback) { timers.add(callback); return callback; },
  };
  vm.createContext(context);
  vm.runInContext(opening + '\nopenFromCapri();', context);
  assert.equal(window.visible, false);
  assert.equal(window.bounds.width, 980);
  assert.equal(timers.size, 1);
  ipcMain.emit('mf:ready', { sender: window.webContents });
  assert.equal(window.visible, true);
  assert.equal(timers.size, 0);
  assert.deepEqual(sent.at(-1), ['mf:visible', 'main']);
  context.currentPage = 'notes';
  vm.runInContext('openFromCapri();', context);
  assert.equal(window.visible, false, 'A second click closes the menu');
  vm.runInContext('openFromCapri();', context);
  assert.equal(window.visible, true);
  assert.equal(timers.size, 0);
  assert.deepEqual(sent.at(-1), ['mf:visible', 'notes']);
});
