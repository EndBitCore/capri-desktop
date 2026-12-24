'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

test('Windows watcher dispatches spaced and fragmented click and drag records', () => {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  let killed = false;
  child.kill = () => { killed = true; };
  const module = { exports: {} };
  const context = {
    module, exports: module.exports, Buffer, process: { platform: 'win32' }, setTimeout,
    require: name => name === 'node:child_process' ? { spawn: () => child } : require(name),
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/main/desktop-watch.js'), 'utf8'), context);
  const events = [];
  const watcher = module.exports.watchDrags({
    onClick: p => events.push(['click', p.x, p.y]),
    onClickEffect: p => events.push(['effect', p.x, p.y]),
    onDrag: (p, key) => events.push(['drag', p.x, p.y, key]),
    onUp: p => events.push(['up', p.x, p.y]),
    onSelection: p => events.push(['select', p.x, p.y]),
  });
  child.stdout.emit('data', Buffer.from('click -120 240\r\ndrag 20 30 ctrl\r\ncli'));
  child.stdout.emit('data', Buffer.from('ck 40 50\r\neffect 45 55\r\nup 60 70\r\nselect 80 90\r\n'));
  assert.deepEqual(events, [['click', -120, 240], ['drag', 20, 30, 'ctrl'], ['click', 40, 50], ['effect', 45, 55], ['up', 60, 70], ['select', 80, 90]]);
  watcher.stop();
  assert.equal(killed, true);
});
