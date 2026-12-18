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
  const winKeyState = require('../src/main/win-key-state');
  backpack.register();
  const store = require('../src/main/backpack-store').createBackpackStore(backpack.root, () => path.join(temp, 'old'));

  const src1 = path.join(temp, 'test.txt');
  const src2 = path.join(temp, 'second.txt');
  const src3 = path.join(temp, 'third.txt');
  const src4 = path.join(temp, 'fourth.txt');
  fs.writeFileSync(src1, 'test');
  fs.writeFileSync(src2, 'second');
  fs.writeFileSync(src3, 'third');
  fs.writeFileSync(src4, 'fourth');
  const id1 = store.add({ files: [src1] })[0].id;
  const id2 = store.add({ files: [src2] })[0].id;
  const id3 = store.add({ files: [src3] })[0].id;
  const id4 = store.add({ files: [src4] })[0].id;

  const sender = new EventEmitter();
  sender.getURL = () => 'capri://app/src/renderer/new_datachip.html';
  sender.isDestroyed = () => false;
  sender.send = (channel, value) => sender.emit(channel, value);

  let dragged = null;
  let startDragHook = null;
  sender.startDrag = request => {
    dragged = request;
    startDragHook?.(request);
  };
  const originalFromWebContents = require('electron').BrowserWindow.fromWebContents;
  require('electron').BrowserWindow.fromWebContents = contents => contents === sender ? null : originalFromWebContents(contents);
  sender.on('backpack:error', message => console.error('drag error:', message));
  const event = { sender, senderFrame: { url: sender.getURL() } };
  const drag = (ids = [id1], extra = {}) => ipcMain.emit('backpack:drag', event, { ids, ...extra });
  const finish = result => ipcMain.emit('backpack:dragFinish', event, result);

  if (process.platform === 'win32') {
    assert.equal(winKeyState.isAvailable(), true);
    winKeyState.clearLatch();
    const realMods = winKeyState.readDragModifiers();
    assert.equal(typeof realMods.ctrlHeld, 'boolean');
    assert.equal(typeof realMods.lmbDown, 'boolean');

    let cursor = { x: 100, y: 100 };
    let clock = 1000;
    let mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: false, lmbDown: false };
    backpack.setDragTestHooks({
      winBounds: { x: 50, y: 50, width: 300, height: 200 },
      getCursorScreenPoint: () => cursor,
      now: () => clock,
      graceMs: 60000,
      settleMs: 10,
      keyState: {
        clearLatch() {},
        readDragModifiers: () => mockMods,
      },
    });

    const managed1 = store.file(store.load().items.find(i => i.id === id1));
    const managed2 = store.file(store.load().items.find(i => i.id === id2));
    const managed3 = store.file(store.load().items.find(i => i.id === id3));

    // 1. Drag outside the window keeps the managed source until the OS moves it.
    startDragHook = () => {
      cursor = { x: 600, y: 400 };
      clock += 250;
    };
    const doneMove = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id1]);
    assert.equal(await doneMove, 'move');
    assert.equal(dragged.files.length, 1);
    assert.equal(dragged.icon.isEmpty(), false);
    assert.equal(backpack.ownsDrag(), false);
    assert.equal(fs.existsSync(managed1), true);
    const stateHandler = ipcMain._invokeHandlers?.get('backpack:state');
    assert.ok(stateHandler);
    assert.equal((await stateHandler(event)).items.some(item => item.id === id1), true);

    // 2. If the OS moved the source, remove the missing chip from inventory.
    cursor = { x: 100, y: 100 };
    startDragHook = () => { fs.unlinkSync(managed1); cursor = { x: 600, y: 400 }; clock += 250; };
    const doneSourceMoved = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id1]);
    assert.equal(await doneSourceMoved, 'move');
    assert.equal((await stateHandler(event)).items.some(item => item.id === id1), false);
    assert.equal(fs.existsSync(managed2), true);
    assert.equal(store.load().items.some(item => item.id === id2), true);

    // 3. Escape cancel keeps file in inventory and on disk
    cursor = { x: 100, y: 100 };
    startDragHook = null;
    mockMods = { escPressed: true, rmbPressed: false, ctrlHeld: false };
    const doneEsc = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id2]);
    assert.equal(await doneEsc, 'none');
    assert.equal(fs.existsSync(managed2), true);
    assert.equal(store.load().items.some(item => item.id === id2), true);

    // 4. Drop inside backpack window bounds cancels safely
    cursor = { x: 100, y: 100 };
    mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: false };
    startDragHook = () => {
      cursor = { x: 140, y: 120 };
      clock += 200;
    };
    const doneSelf = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id2]);
    assert.equal(await doneSelf, 'none');
    assert.equal(fs.existsSync(managed2), true);
    assert.equal(store.load().items.some(item => item.id === id2), true);

    // 5. Ctrl held copies without removing from inventory
    cursor = { x: 100, y: 100 };
    mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: true, lmbDown: false };
    startDragHook = () => {
      cursor = { x: 700, y: 400 };
      clock += 200;
    };
    const doneCopy = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id3]);
    assert.equal(await doneCopy, 'copy');
    assert.equal(fs.existsSync(managed3), true);
    assert.equal(store.load().items.some(item => item.id === id3), true);

    // 5b. Async startDrag (returns immediately while lmbDown is true inside window, then user drags outside and releases)
    cursor = { x: 100, y: 100 };
    mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: false, lmbDown: true };
    startDragHook = null;
    const doneAsyncMove = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id3]);
    // Must stay active while LMB is still down!
    assert.equal(backpack.ownsDrag(), true);
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(backpack.ownsDrag(), true);
    // Simulate user dragging outside window and releasing LMB
    cursor = { x: 800, y: 500 };
    clock += 250;
    mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: false, lmbDown: false };
    assert.equal(await doneAsyncMove, 'move');
    assert.equal(backpack.ownsDrag(), false);
    assert.equal((await stateHandler(event)).items.some(item => item.id === id3), true);

    // 5c. Async startDrag with Ctrl held on release -> copies and keeps item
    cursor = { x: 100, y: 100 };
    mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: false, lmbDown: true };
    const doneAsyncCopy = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id3]);
    assert.equal(backpack.ownsDrag(), true);
    cursor = { x: 800, y: 500 };
    clock += 250;
    mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: true, lmbDown: true };
    await new Promise(resolve => setTimeout(resolve, 40));
    mockMods = { escPressed: false, rmbPressed: false, ctrlHeld: true, lmbDown: false };
    assert.equal(await doneAsyncCopy, 'copy');
    assert.equal(backpack.ownsDrag(), false);
    assert.equal(fs.existsSync(managed3), true);
    assert.equal((await stateHandler(event)).items.some(item => item.id === id3), true);

    // The OLE target can explicitly confirm an unoptimized move (copy completed, source must remove).
    cursor={x:100,y:100};mockMods={escPressed:false,rmbPressed:false,ctrlHeld:false,lmbDown:true};
    const confirmed=new Promise(resolve=>sender.once('backpack:dragDone',resolve));
    drag([id3]);
    backpack.finishDrag({effect:'move',confirmedMove:true});
    assert.equal(await confirmed,'move');
    assert.equal((await stateHandler(event)).items.some(item=>item.id===id3),false);
    assert.ok(fs.existsSync(managed3),'source stays recoverable during undo grace period');
    const undo=await ipcMain._invokeHandlers.get('backpack:action')(event,'undoDrag',{});
    assert.equal(undo.ok,true);
    assert.ok((await stateHandler(event)).items.some(item=>item.id===id3));
    mockMods={escPressed:false,rmbPressed:false,ctrlHeld:false,lmbDown:false};

    // A native drop into another Capri window waits for the current gesture and moves the original chip.
    const destination=store.createTab('Another window');
    const target={ getURL:sender.getURL };
    require('electron').BrowserWindow.fromWebContents=contents=>contents===sender||contents===target?null:originalFromWebContents(contents);
    mockMods={escPressed:false,rmbPressed:false,ctrlHeld:false,lmbDown:true};
    drag([id2]);
    const add=ipcMain._invokeHandlers.get('backpack:add')({sender:target,senderFrame:{url:target.getURL()}},{files:[managed2],tabId:destination.id,move:true});
    backpack.finishDrag({effect:'move',confirmedMove:true});
    assert.equal((await add).ok,true);
    assert.equal((await stateHandler(event)).items.find(item=>item.id===id2).tabId,destination.id);
    assert.equal(fs.existsSync(managed2),false);
    mockMods={escPressed:false,rmbPressed:false,ctrlHeld:false,lmbDown:false};

    const clipboard=require('electron').clipboard,fileClipboard=require('../src/main/file-clipboard');
    const originalText=clipboard.readText,originalFileRead=fileClipboard.read;
    try{
      clipboard.readText=async()=>'';
      for(const move of [true,false]){
        const source=path.join(temp,move?'cut-from-explorer.txt':'copy-from-explorer.txt');
        fs.writeFileSync(source,'clipboard transfer');
        fileClipboard.read=async()=>({files:[source],move});
        const reply=await ipcMain._invokeHandlers.get('backpack:action')(event,'capture',{tabId:destination.id,move:true});
        assert.equal(reply.ok,true);assert.equal(fs.existsSync(source),!move);
        assert.ok((await stateHandler(event)).items.some(item=>item.name===path.basename(source)&&item.tabId===destination.id));
      }
    }finally{clipboard.readText=originalText;fileClipboard.read=originalFileRead;}

    // 6. Missing file emits error + dragDone('Error') and cleans up ownsDrag
    startDragHook = null;
    fs.unlinkSync(store.file(store.load().items.find(item => item.id === id4)));
    const errPromise = new Promise(resolve => sender.once('backpack:error', resolve));
    const doneErr = new Promise(resolve => sender.once('backpack:dragDone', resolve));
    drag([id4]);
    assert.match(await errPromise, /не найден/i);
    assert.equal(await doneErr, 'Error');
    assert.equal(backpack.ownsDrag(), false);

    backpack.setDragTestHooks({});
    console.log('Backpack drag state passed: source retention, OS move, Esc, self-drop, Ctrl copy, and error cleanup.');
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
    fs.unlinkSync(managed);
    finish({ effect: 'move', copy: false });
    assert.equal(store.load().items.some(item => item.id === id1), false);
    assert.equal(fs.existsSync(managed), false);
    console.log('Backpack drag state passed: native payload, cancel, Ctrl copy and OS move.');
  }
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
