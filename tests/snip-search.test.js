'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');

test('a late capture cannot replace a newer selection or its search results', async () => {
  const handlers = new Map();
  const display = { bounds: { x: 0, y: 0, width: 800, height: 600 }, workArea: { x: 0, y: 0, width: 800, height: 600 } };
  let window;
  class BrowserWindow extends EventEmitter {
    constructor() {
      super();
      window = this;
      this.webContents = Object.assign(new EventEmitter(), { send() {}, executeJavaScript: async () => {} });
    }
    setMenu() {}
    setAlwaysOnTop() {}
    setContentProtection() {}
    async loadURL() {}
    show() {}
    hide() {}
    setBounds() {}
    moveTop() {}
    focus() {}
    isDestroyed() { return false; }
    isVisible() { return false; }
  }
  const load = Module._load;
  Module._load = function (name, ...args) {
    return name === 'electron' ? { BrowserWindow, ipcMain: { on() {}, handle: (name, handler) => handlers.set(name, handler) } }
      : load.call(this, name, ...args);
  };
  let snip;
  try { snip = require('../src/main/snip'); } finally { Module._load = load; }

  const first = Promise.withResolvers();
  const snapshot = { getSize: () => display.bounds, crop: rect => ({ name: rect.x === 5 ? 'old' : 'new' }) };
  let captures = 0;
  const analyzed = [];
  snip.init({
    displayAt: () => display, windows: () => [], motion: () => 'reduced', volume: () => 0,
    capture: () => { captures++; return first.promise; },
    analyze: async image => { analyzed.push(image.name); return { ok: true, text: image.name }; },
  });
  await snip.open({ x: 0, y: 0 });
  const event = { sender: window.webContents };
  const args = { action: 'search', rect: { x: 5, y: 5, w: 60, h: 60 } };
  const old = handlers.get('snip:analyze')(event, args);
  const latest = handlers.get('snip:analyze')(event, { ...args, rect: { ...args.rect, x: 10 } });
  first.resolve(snapshot);
  assert.deepEqual(await latest, { ok: true, text: 'new' });
  assert.equal((await old).ok, false);
  assert.deepEqual(analyzed, ['new']);
  assert.equal(captures, 1);
});
