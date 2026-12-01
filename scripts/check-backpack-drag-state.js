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

  const src1 = path.join(temp, 'test.txt');
  const src2 = path.join(temp, 'second.txt');
  fs.writeFileSync(src1, 'test');
  fs.writeFileSync(src2, 'second');
  const id1 = store.add({ files: [src1] })[0].id;
  const id2 = store.add({ files: [src2] })[0].id;

  const sender = new EventEmitter();
  sender.getURL = () => 'capri://app/src/renderer/backpack-window.html';
  sender.isDestroyed = () => false;
  sender.send = (channel, value) => sender.emit(channel, value);

  let dragged = null;
  let startDragHook = null;
  sender.startDrag = request => {
    dragged = request;
    startDragHook?.(request);
  };
  const event = { sender, senderFrame: { url: sender.getURL() } };
  const drag = (ids = [id1]) => ipcMain.emit('backpack:drag', event, { ids });
  const finish = result => ipcMain.emit('backpack:dragFinish', event, result);

  if (process.platform === 'win32') {
    // 1. Single file drag: synchronous startDrag with non-empty icon, file stays if not deleted by drop target
    const done1 = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id1]);
    assert.equal(await done1, 'copy');
    assert.equal(dragged.files.length, 1);
    assert.equal(dragged.file, dragged.files[0]);
    assert.equal(dragged.icon.isEmpty(), false);
    assert.equal(backpack.ownsDrag(), false);
    assert.equal(store.load().items.some(item => item.id === id1), true);

    // 2. Multi-file drag: all selected files passed to native startDrag
    dragged = null;
    const done2 = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id1, id2]);
    assert.equal(await done2, 'copy');
    assert.equal(dragged.files.length, 2);
    assert.equal(backpack.ownsDrag(), false);

    // 3. OS move target removes file from disk during startDrag -> inventory cleans up item
    startDragHook = request => fs.unlinkSync(request.files[0]);
    const done3 = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id1]);
    assert.equal(await done3, 'move');
    startDragHook = null;
    assert.equal(backpack.ownsDrag(), false);
    assert.equal(store.load().items.some(item => item.id === id1), false);

    // 4. Missing file emits error + dragDone('Error') and does not leave ownsDrag stuck
    fs.unlinkSync(store.file(store.load().items.find(item => item.id === id2)));
    const errPromise = new Promise(resolve => sender.once('backpack:error', resolve));
    const doneErr = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id2]);
    assert.match(await errPromise, /не найден/i);
    assert.equal(await doneErr, 'Error');
    assert.equal(backpack.ownsDrag(), false);

    console.log('Backpack drag state passed: native Windows startDrag, multi-file, OS move sync, and error cleanup.');
  } else {
    drag([id1]);
    assert.equal(dragged.files.length, 1);
    assert.equal(fs.existsSync(dragged.files[0]), true);
    assert.equal(dragged.icon.isEmpty(), false);
    finish({ effect: 'none', copy: false });
    assert.equal(store.load().items.some(item => item.id === id1), true);
    drag([id1]);
    finish({ effect: 'copy', copy: true });
    assert.equal(store.load().items.some(item => item.id === id1), true);
    drag([id1]);
    const managed = dragged.files[0];
    finish({ effect: 'copy', copy: false });
    assert.equal(store.load().items.some(item => item.id === id1), false);
    assert.equal(fs.existsSync(managed), false);
    console.log('Backpack drag state passed: native payload, cancel, Ctrl copy and default move.');
  }
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
