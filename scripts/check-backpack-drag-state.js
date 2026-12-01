'use strict';
const { app, ipcMain } = require('electron');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-drag-state-'));
app.setPath('userData', path.join(temp, 'session'));
app.whenReady().then(async () => {
  require('../src/main/config').save({ capriData: temp });
  const backpack = require('../src/main/backpack');
  backpack.register();
  const store = require('../src/main/backpack-store').createBackpackStore(backpack.root, () => path.join(temp, 'old'));
  const source = path.join(temp, 'test.txt');
  fs.writeFileSync(source, 'test');
  const id = store.add({ files: [source] })[0].id;
  const sender = new EventEmitter();
  sender.getURL = () => 'capri://app/src/renderer/backpack-window.html';
  sender.isDestroyed = () => false;
  sender.send = (channel, value) => sender.emit(channel, value);
  let dragged = null;
  sender.startDrag = request => { dragged = request; };
  const event = { sender, senderFrame: { url: sender.getURL() } };
  const drag = () => ipcMain.emit('backpack:drag', event, { ids: [id] });
  const finish = result => ipcMain.emit('backpack:dragFinish', event, result);
  if (process.platform === 'win32') {
    const done = new Promise((resolve, reject) => {
      sender.once('backpack:dragDone', resolve);
      setTimeout(() => reject(Error('Native drag did not finish.')), 10000).unref();
    });
    drag();
    assert.equal(await done, 'none');
    assert.equal(store.load().items.some(item => item.id === id), true);
    console.log('Backpack drag state passed: cancelled Windows drag keeps the file.');
  } else {
    drag();
    assert.equal(dragged.files.length, 1);
    assert.equal(fs.existsSync(dragged.files[0]), true);
    finish({ effect: 'none', copy: false });
    assert.equal(store.load().items.some(item => item.id === id), true);
    drag();
    finish({ effect: 'copy', copy: true });
    assert.equal(store.load().items.some(item => item.id === id), true);
    drag();
    const managed = dragged.files[0];
    finish({ effect: 'copy', copy: false });
    assert.equal(store.load().items.some(item => item.id === id), false);
    assert.equal(fs.existsSync(managed), false);
    console.log('Backpack drag state passed: native payload, cancel, Ctrl copy and default move.');
  }
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
