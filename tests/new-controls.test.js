'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { controlRequest } = require('../src/main/control-request');
const { PointerOverlay } = require('../src/main/pointer-overlay');

test('Russian control phrases preserve the actual task', () => {
  for (const text of ['возьми под контроль и открой блокнот', 'возьми ПК под контроль и открой блокнот', 'управляй пк, открой блокнот', 'Капри, возьми под контроль мой компьютер и открой блокнот']) {
    assert.equal(controlRequest(text)?.task, 'открой блокнот', text);
  }
  assert.equal(controlRequest('возьми под контроль')?.task, '');
  assert.equal(controlRequest('не управляй пк'), null);
  assert.equal(controlRequest('что значит возьми под контроль?'), null);
  assert.equal(controlRequest('привет, как дела?'), null);
});

function fixture() {
  let tick, cancelled = 0;
  const windows = [], point = { x: -1200, y: 500 };
  class Window {
    constructor(options) { this.options = options; this.dead = false; windows.push(this); }
    setIgnoreMouseEvents(on) { this.clickThrough = on; }
    setAlwaysOnTop() {}
    loadURL(url) { this.url = url; return Promise.resolve(); }
    once(_name, cb) { this.ready = cb; }
    showInactive() { this.shown = true; }
    setPosition(x, y) { this.pos = { x, y }; }
    setOpacity(x) { this.opacity = x; }
    isDestroyed() { return this.dead; }
    destroy() { this.dead = true; }
  }
  const pointer = new PointerOverlay({ BrowserWindow: Window, screen: { getCursorScreenPoint: () => point },
    every: cb => { tick = cb; return 1; }, cancel: () => cancelled++ });
  return { pointer, windows, point, tick: () => tick(), cancelled: () => cancelled };
}

test('visible pointer follows negative-coordinate and scaled monitors without taking clicks or focus', () => {
  const f = fixture(); assert.equal(f.pointer.start(), true);
  const w = f.windows[0]; w.ready();
  assert.equal(w.shown, true); assert.equal(w.clickThrough, true); assert.equal(w.options.focusable, false);
  assert.deepEqual(w.pos, { x: -1204, y: 496 });
  f.point.x = 2000; f.tick(); assert.equal(w.pos.x, 1996);
  f.pointer.stop(); assert.equal(w.dead, true); assert.equal(f.cancelled(), 1);
});

test('pointer is removed from captures and restored even after failed capture', async () => {
  const f = fixture(); f.pointer.start();
  await assert.rejects(f.pointer.capture(async () => { assert.equal(f.windows[0].opacity, 0); throw Error('capture'); }), /capture/);
  assert.equal(f.windows[0].opacity, 1);
  f.pointer.stop(); f.windows[0].ready(); assert.notEqual(f.windows[0].shown, true);
  assert.equal(await f.pointer.capture(async () => 5), 5);
});

test('bindings accept function keys, modifier names and spaced combinations', () => {
  const computer = require('../src/main/computer');
  const pc = require('../src/main/pctools');
  assert.deepEqual(computer.codesOf('ControlLeft KeyA'), [0x11, 0x41]);
  assert.deepEqual(computer.codesOf('win+pageup'), [0x5b, 0x21]);
  assert.deepEqual(computer.codesOf('f8'), [0x77]);
  assert.deepEqual(pc.keyCodes('Ctrl Shift Escape'), [0x11, 0x10, 0x1b]);
  assert.deepEqual(pc.keyCodes('ControlLeft+KeyA'), [0x11, 0x41]);
});

test('failed confirmation releases the control lock; blocked pointer is reported instead of a fake success', async t => {
  const computer = require('../src/main/computer');
  const apps = require('../src/main/apps');
  const previous = apps.powershell; let script;
  apps.powershell = async code => { script = code; return 'BLOCKED'; };
  t.after(() => apps.powershell = previous);
  const failed = await computer.operate({ task: 'test' }, { confirm: async () => { throw Error('confirmation failed'); } });
  assert.match(failed.error, /confirmation failed/);
  const next = await computer.operate({ task: 'test' }, { confirm: async () => false });
  assert.equal(next.error, 'the user said no');
  assert.equal(await computer.glide(-100, 40), 'BLOCKED');
  assert.match(script, /SetThreadDpiAwarenessContext/);
  assert.match(script, /GetAsyncKeyState\(0x77\)/);
});
