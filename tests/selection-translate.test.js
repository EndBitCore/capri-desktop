'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

test('a browser drag must confirm selected text before it can offer a single translation', async () => {
  let panel, activate, requests = 0, finish;
  let hasText = false;
  let browserContext = true;
  let ownWindow = false;
  const timers = new Map();
  class BrowserWindow {
    constructor() { panel = this; this.webContents = { send() {} }; }
    isDestroyed() { return false; }
    isVisible() { return this.visible; }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    setBounds(bounds) { this.bounds = bounds; }
    getBounds() { return this.bounds; }
    setMenu() {}
    setAlwaysOnTop() {}
    moveTop() {}
    on() {}
    async loadURL() {}
  }
  const module = { exports: {} };
  runInNewContext(readFileSync(require.resolve('../src/main/selection-translate'), 'utf8'), {
    module, __dirname,
    require: name => name === 'electron' ? {
      BrowserWindow, ipcMain: { on(_name, fn) { activate = fn; } },
      screen: { screenToDipPoint: point => point, getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }) },
    } : require(name),
    setTimeout(fn, delay) { timers.set(delay, fn); return delay; },
    clearTimeout(delay) { timers.delete(delay); },
  });
  const translator = module.exports;
  translator.init({
    enabled: () => true, foreground: async () => 'browser', isOwnWindow: () => ownWindow,
    selectionBounds: async () => ({ selected: false, textContext: !browserContext, browserContext }),
    probeSelection: async () => hasText,
    translate: () => { requests++; return new Promise(resolve => { finish = resolve; }); },
  });
  translator.selection({ x: 100, y: 100 }, { x: 40, y: 100 });
  await timers.get(125)();
  assert.equal(panel, undefined);
  assert.equal(requests, 0);
  hasText = true;
  translator.selection({ x: 100, y: 100 }, { x: 40, y: 100 });
  await timers.get(125)();
  assert.equal(panel.isVisible(), true);
  assert.equal(requests, 0);
  const pending = activate({ sender: panel.webContents });
  await activate({ sender: panel.webContents });
  assert.equal(requests, 1);
  finish({ ok: true });
  await pending;
  assert.equal(panel.isVisible(), false);
  browserContext = false;
  translator.selection({ x: 100, y: 100 }, { x: 40, y: 100 });
  await timers.get(125)();
  assert.equal(panel.isVisible(), true);
  ownWindow = true;
  translator.selection({ x: 100, y: 100 }, { x: 40, y: 100 });
  await timers.get(125)();
  assert.equal(panel.isVisible(), false);
});
