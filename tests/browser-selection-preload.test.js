'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');

test('browser signals selection after the mouse default action', () => {
  const handlers = {}, sent = [], timers = new Map();
  let selected = false, serial = 0;
  const context = {
    process: { isMainFrame: true },
    require: () => ({
      contextBridge: { executeInMainWorld() {} },
      ipcRenderer: { send: channel => sent.push(channel) },
    }),
    window: {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      getSelection: () => ({ isCollapsed: !selected }),
    },
    document: { hasFocus: () => true, activeElement: null },
    setTimeout: fn => { timers.set(++serial, fn); return serial; },
    clearTimeout: id => timers.delete(id),
  };
  vm.runInNewContext(readFileSync(require.resolve('../src/browser-preload'), 'utf8'), context);
  handlers.mouseup({ isTrusted: true, button: 0 });
  selected = true;
  assert.deepEqual(sent, []);
  for (const fn of timers.values()) fn();
  assert.deepEqual(sent, ['browser:selection']);
  handlers.mouseup({ isTrusted: false, button: 0 });
  assert.equal(serial, 1);
});
