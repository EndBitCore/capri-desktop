'use strict';
const { app, BrowserWindow, ipcMain, clipboard, ClipboardItem, nativeImage, shell, dialog, screen } = require('electron');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const fs = require('node:fs');
const config = require('./config');
const root = () => config.load().backpackRoot || path.join(require('./sibling').root(), 'Capri-chip');
const legacyRoot = () => path.join(require('./sibling').root(), 'memory', 'backpack');
const store = require('./backpack-store').createBackpackStore(root, legacyRoot);
const windowURL = 'capri://app/src/renderer/backpack-window.html';
const ownURL = /^capri:\/\/app\/src\/renderer\/(?:index|mainframe|backpack-window)\.html(?:[?#]|$)/;
const windows = new Set();
let worker, dragResponse;
let sendReaction = () => {};
let sendToChat = () => {};

function startDragWorker() {
  if (process.platform !== 'win32' || worker) return;
  const script = path.join(__dirname, 'backpack-drag.ps1').replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');
  const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  });
  worker = child;
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    const resolve = dragResponse;
    dragResponse = null;
    resolve?.(line.trim());
  });
  const stopped = () => {
    if (worker !== child) return;
    worker = null;
    const resolve = dragResponse;
    dragResponse = null;
    resolve?.('Error');
  };
  child.on('error', stopped);
  child.on('exit', stopped);
  child.stdin.on('error', stopped);
}

const WINDOW_PAD = 14;
const DEFAULT_WIDTH = 560 + WINDOW_PAD;
const DEFAULT_HEIGHT = 256 + WINDOW_PAD;
const MIN_WIDTH = 380 + WINDOW_PAD;
const MIN_HEIGHT = 210 + WINDOW_PAD;
const MAX_WIDTH = 780 + WINDOW_PAD;
const MAX_HEIGHT = 440 + WINDOW_PAD;

function open({ newWindow = false } = {}) {
  const existing = [...windows].reverse().find(win => !win.isDestroyed());
  if (existing && !newWindow) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return;
  }
  startDragWorker();
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const maxW = Math.min(MAX_WIDTH, area.width);
  const maxH = Math.min(MAX_HEIGHT, area.height);
  const minW = Math.min(MIN_WIDTH, maxW);
  const minH = Math.min(MIN_HEIGHT, maxH);
  const saved = config.load().backpackSize || {};
  const width = Math.min(Math.max(minW, Number(saved.width) || DEFAULT_WIDTH), maxW);
  const height = Math.min(Math.max(minH, Number(saved.height) || DEFAULT_HEIGHT), maxH);
  const offset = Math.min(windows.size, 5) * 22;
  const win = new BrowserWindow({
    width, height, minWidth: minW, minHeight: minH, maxWidth: maxW, maxHeight: maxH,
    x: area.x + Math.max(0, area.width - width - 32 - offset),
    y: area.y + Math.min(area.height - height, 48 + offset),
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: true, maximizable: false, show: false,
    webPreferences: { preload: path.join(__dirname, '../backpack-preload.js'), contextIsolation: true, sandbox: true },
  });
  win.setMenu(null);
  windows.add(win);
  let resizeTimer = null;
  win.on('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      try {
        const [w, h] = win.getSize();
        config.save({ backpackSize: { width: w, height: h } });
      } catch {}
    }, 250);
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    clearTimeout(resizeTimer);
    windows.delete(win);
  });
  win.loadURL(windowURL).catch(error => {
    console.error('[capri] chip window:', error);
    if (!win.isDestroyed()) win.destroy();
  });
}

function toggle() {
  const focused = BrowserWindow.getFocusedWindow();
  if (windows.has(focused)) focused.hide();
  else open();
}

function ownsDrag() {
  return Boolean(dragResponse) || windows.has(BrowserWindow.getFocusedWindow());
}

async function setRoot(destination) {
  if (dragResponse) throw Error('Сначала завершите перетаскивание.');
  if (path.resolve(root()).toLowerCase() === path.resolve(destination).toLowerCase()) return root();
  store.relocate(destination);
  config.save({ backpackRoot: destination });
  changed();
  return root();
}
function dragBoltIcon() {
  const size = 64, pixels = Buffer.alloc(size * size * 4);
  const paint = (points, color) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i], b = points[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) { const at = (y * size + x) * 4; pixels[at] = color[2]; pixels[at + 1] = color[1]; pixels[at + 2] = color[0]; pixels[at + 3] = 255; }
    }
  };
  paint([[39,2],[11,35],[27,35],[20,62],[55,22],[36,22]], [104,41,198]);
  paint([[36,1],[12,33],[28,33],[23,57],[51,23],[34,23]], [255,25,112]);
  paint([[33,9],[24,28],[35,28],[26,44],[40,26],[31,26]], [21,239,118]);
  return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}
let timer, busy = false, last = '';
function changed() {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && ownURL.test(window.webContents.getURL())) window.webContents.send('backpack:changed');
  }
}
async function capture(automatic = false, tabId) {
  if (busy) { if (automatic) return; throw Error('Запись уже идёт, повторите через секунду.'); }
  busy = true;
  try {
    const text = await clipboard.readText();
    let png = null;
    for (const entry of await clipboard.read()) {
      if (entry.types.includes('image/png')) { png = Buffer.from(await (await entry.getType('image/png')).arrayBuffer()); break; }
    }
    const fileClip = !automatic || (!png && !text.trim()) ? await require('./file-clipboard').read() : null;
    const input = fileClip?.files?.length ? { files: fileClip.files } : png ? { png } : { text };
    const signature = createHash('sha256').update(input.png || JSON.stringify(input)).digest('hex');
    if (automatic && signature === last) return;
    if (automatic && !text.trim() && !png && !fileClip?.files?.length) { last = signature; return; }
    store.add({ ...input, tabId }); last = signature; changed();
    return true;
  } finally { busy = false; }
}
function register({ react, chat } = {}) {
  if (react) sendReaction = react;
  if (chat) sendToChat = chat;
  const guard = event => {
    if (!ownURL.test(event.senderFrame?.url || event.sender.getURL())) throw Error('Откройте рюкзак Капри.');
  };
  ipcMain.handle('backpack:add', (event, input) => {
    guard(event);
    try {
      if (dragResponse) throw Error('Сначала завершите перетаскивание.');
      const items = store.add({ text: input?.text, files: input?.files, tabId: input?.tabId, move: input?.move === true });
      changed();
      if (input?.files?.length) sendReaction('put');
      return { ok: true, items };
    } catch (error) { changed(); return { ok: false, error: error.message }; }
  });
  ipcMain.handle('backpack:state', event => { guard(event); return { ...store.load(), root: root(), motion: config.load().motion || 'auto' }; });
  ipcMain.handle('backpack:openWindow', event => { guard(event); open(); });
  ipcMain.handle('backpack:pickFiles', async (event, folders) => {
    guard(event);
    const properties = folders === true ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'];
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties });
    return result.filePaths;
  });
  ipcMain.on('backpack:resize', (event, size) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || !windows.has(win)) return;
    const bounds = win.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    const maxW = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, area.x + area.width - bounds.x));
    const maxH = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, area.y + area.height - bounds.y));
    const width = Math.round(Math.max(MIN_WIDTH, Math.min(maxW, Number(size?.width) || bounds.width)));
    const height = Math.round(Math.max(MIN_HEIGHT, Math.min(maxH, Number(size?.height) || bounds.height)));
    win.setBounds({ x: bounds.x, y: bounds.y, width, height });
  });
  ipcMain.on('backpack:window', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!windows.has(win)) return;
    if (action === 'close') win.close();
    if (action === 'minimize') win.minimize();
    if (action === 'new') open({ newWindow: true });
  });
  ipcMain.handle('backpack:mediaPreview', async (event, id) => {
    guard(event);
    const item = store.load().items.find(entry => entry.id === id);
    if (!item || item.kind !== 'media') return '';
    const file = store.file(item);
    let source = file;
    if (/\.(mp4|webm|mov|mkv|avi|wmv|flv|m4v)$/i.test(file)) {
      const { mtimeMs, size } = await fs.promises.stat(file);
      const key = createHash('sha256').update(JSON.stringify([file, mtimeMs, size])).digest('hex');
      const cache = path.join(app.getPath('userData'), 'chip-thumbnails');
      await fs.promises.mkdir(cache, { recursive: true });
      source = path.join(cache, `${key}.jpg`);
      if (!fs.existsSync(source)) {
        const bundled = require('ffmpeg-static');
        const ffmpeg = bundled && fs.existsSync(bundled) ? bundled : 'ffmpeg';
        await new Promise(resolve => execFile(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=320:-1', '-y', source], { timeout: 15000, windowsHide: true }, () => resolve()));
      }
    }
    const image = nativeImage.createFromPath(source);
    if (image.isEmpty()) return '';
    const { width } = image.getSize();
    return (width > 320 ? image.resize({ width: 320, quality: 'good' }) : image).toDataURL();
  });
  ipcMain.handle('backpack:action', async (event, action, input) => {
    guard(event);
    try {
      if (dragResponse && action !== 'icon') throw Error('Сначала завершите перетаскивание.');
      if (action === 'capture' || action === 'paste') await capture(false, input?.tabId);
      else if (action === 'watch') { store.setWatch(input); last = ''; changed(); }
      else if (action === 'createTab') { const tab = store.createTab(input?.name); changed(); return { ok: true, tab }; }
      else if (action === 'renameTab') { store.renameTab(input?.id, input?.name); changed(); }
      else if (action === 'deleteTab') { const result = store.deleteTab(input?.id); changed(); return { ok: true, ...result }; }
      else {
        const item = store.load().items.find(item => item.id === input?.id);
        if (!item) throw Error('Чип не найден.');
        const file = store.file(item);
        if (action === 'delete') { await shell.trashItem(file); store.forget(item.id); changed(); }
        else if (action === 'rename') { store.rename(item.id, input.name); changed(); }
        else if (action === 'pin') { const pinned = store.togglePin(item.id); changed(); return { ok: true, pinned }; }
        else if (action === 'moveToTab') { store.moveToTab(item.id, input.tabId); changed(); }
        else if (action === 'desktop') { store.exportTo(item.id, app.getPath('desktop'), { copy: input.copy === true }); changed(); if (!input.copy) sendReaction('take'); }
        else if (action === 'move') { store.move(item.id, input.before); changed(); }
        else if (action === 'tags') { store.update(item.id, input.tags); changed(); }
        else if (action === 'take') {
          const taken = store.withdraw(item.id);
          changed();
          if (windows.has(BrowserWindow.fromWebContents(event.sender))) sendToChat(taken);
          sendReaction('take');
          return { ok: true, item: taken };
        }
        else if (action === 'icon') {
          const icon = await app.getFileIcon(file, { size: 'large' }).catch(() => null);
          return { ok: true, url: icon?.toDataURL() || '' };
        }
        else if (action === 'reveal') { shell.showItemInFolder(file); }
        else if (action === 'copy') {
          const ids = new Set(Array.isArray(input.ids) ? input.ids.slice(0, 100) : []);
          const selection = ids.size > 1 ? store.load().items.filter(entry => ids.has(entry.id)) : [];
          if (selection.length > 1) await require('./file-clipboard').write(selection.map(entry => store.file(entry)), false);
          else if (item.kind === 'text' || item.kind === 'link') await clipboard.writeText(item.text);
          else {
            const image = /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(file) ? nativeImage.createFromPath(file) : null;
            if (image && !image.isEmpty()) await clipboard.write([new ClipboardItem({ 'image/png': new Blob([image.toPNG()], { type: 'image/png' }) })]);
            else await require('./file-clipboard').write([file], false);
          }
        } else if (action === 'open') {
          if (item.kind === 'link' && /^https?:\/\/[^\s]+$/i.test(item.text.trim())) await shell.openExternal(item.text.trim());
          else { const error = await shell.openPath(file); if (error) throw Error(error); }
        }
        else throw Error('Неизвестное действие.');
      }
      return { ok: true };
    } catch (error) { return { ok: false, error: error.message }; }
  });
  ipcMain.on('backpack:drag', async (event, request) => {
    let effect = 'None';
    let authorized = false;
    try {
      guard(event);
      authorized = true;
      const ids = new Set(Array.isArray(request?.ids) ? request.ids.slice(0, 100) : [request]);
      const items = store.load().items.filter(item => ids.has(item.id));
      if (!items.length) throw Error('Чип не найден.');
      const files = items.map(item => store.file(item));
      if (process.platform !== 'win32') {
        event.sender.startDrag({ files, icon: dragBoltIcon() });
        return;
      }
      if (dragResponse) return;
      startDragWorker();
      const data = Buffer.from(JSON.stringify({ paths: files, copy: request?.copy === true })).toString('base64');
      effect = await new Promise(resolve => {
        dragResponse = resolve;
        worker.stdin.write(data + '\n');
      });
      if (effect === 'Error') throw Error('Windows не смогла начать перенос.');
      if (effect === 'Move') {
        for (const [index, item] of items.entries()) {
          if (fs.existsSync(files[index])) store.withdraw(item.id);
          else store.forget(item.id);
        }
        changed();
        sendReaction('take');
      }
    } catch (error) {
      effect = 'Error';
      changed();
      if (authorized && !event.sender.isDestroyed()) event.sender.send('backpack:error', error.message);
    } finally {
      if (authorized && !event.sender.isDestroyed()) event.sender.send('backpack:dragDone', effect);
    }
  });
  const report = error => {
    for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed() && ownURL.test(window.webContents.getURL())) window.webContents.send('backpack:error', error.message);
  };
  timer = setInterval(() => {
    try { if (!dragResponse && store.load().watch) capture(true).catch(report); }
    catch (error) { report(error); }
  }, 1500);
  timer.unref();
  app.on('before-quit', () => { clearInterval(timer); worker?.kill(); });
}
module.exports = { register, open, toggle, root, setRoot, ownsDrag };
