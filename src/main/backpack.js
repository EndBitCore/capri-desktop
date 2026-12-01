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
let nativeDragActive = false;
let pendingDrag = null;
let dragTimeout = null;
let dragWorker = null;
let dragResponse = null;
let sendReaction = () => {};
let sendToChat = () => {};

function startDragWorker() {
  if (process.platform !== 'win32' || dragWorker) return;
  const script = path.join(__dirname, 'backpack-drag.ps1').replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');
  const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  });
  dragWorker = child;
  createInterface({ input: child.stdout }).on('line', line => {
    const resolve = dragResponse;
    dragResponse = null;
    resolve?.(line.trim());
  });
  const stopped = () => {
    if (dragWorker !== child) return;
    dragWorker = null;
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

function open() {
  const pointer = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(pointer).workArea;
  const position = (width, height, offset = 0) => {
    const gap = 18;
    const beside = pointer.x + gap + width <= area.x + area.width
      ? pointer.x + gap : pointer.x - width - gap;
    return {
      x: Math.round(Math.max(area.x, Math.min(area.x + area.width - width, beside + offset))),
      y: Math.round(Math.max(area.y, Math.min(area.y + area.height - height, pointer.y - height / 2 + offset))),
    };
  };
  const existing = [...windows].reverse().find(win => !win.isDestroyed());
  if (existing) {
    if (existing.isMinimized()) existing.restore();
    const [width, height] = existing.getSize();
    const { x, y } = position(width, height);
    existing.setPosition(x, y);
    existing.show();
    existing.focus();
    return;
  }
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
    ...position(width, height, offset),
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
  return nativeDragActive || windows.has(BrowserWindow.getFocusedWindow());
}

async function setRoot(destination) {
  if (nativeDragActive) throw Error('Сначала завершите перетаскивание.');
  if (path.resolve(root()).toLowerCase() === path.resolve(destination).toLowerCase()) return root();
  store.relocate(destination);
  config.save({ backpackRoot: destination });
  changed();
  return root();
}
let busy = false, last = '';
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
  startDragWorker();
  if (react) sendReaction = react;
  if (chat) sendToChat = chat;
  const guard = event => {
    if (!ownURL.test(event.senderFrame?.url || event.sender.getURL())) throw Error('Откройте рюкзак Капри.');
  };
  ipcMain.handle('backpack:add', (event, input) => {
    guard(event);
    try {
      if (nativeDragActive) throw Error('Сначала завершите перетаскивание.');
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
  });
  ipcMain.handle('backpack:mediaPreview', async (event, id) => {
    guard(event);
    const item = store.load().items.find(entry => entry.id === id);
    if (!item || !['media', 'file'].includes(item.kind)) return '';
    const file = store.file(item);
    if (item.kind === 'file') {
      let iconFile = file;
      if (/\.lnk$/i.test(file)) {
        try {
          const link = shell.readShortcutLink(file);
          iconFile = [link.icon, link.target].find(candidate => candidate && fs.existsSync(candidate)) || file;
        } catch {}
      }
      if (/\.ico$/i.test(iconFile)) {
        const image = nativeImage.createFromPath(iconFile);
        if (!image.isEmpty()) return image.toDataURL();
      }
      const icon = await app.getFileIcon(iconFile, { size: 'large' }).catch(() => null);
      return icon?.toDataURL() || '';
    }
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
      if (nativeDragActive && action !== 'icon') throw Error('Сначала завершите перетаскивание.');
      if (action === 'capture' || action === 'paste') await capture(false, input?.tabId);
      else if (action === 'folder') {
        const tabs = store.load().tabs;
        const group = tabs.find(tab => tab.id === input?.tabId) || tabs[0];
        const directory = path.join(root(), group.folder);
        await fs.promises.mkdir(directory, { recursive: true });
        const error = await shell.openPath(directory);
        if (error) throw Error(error);
      }
      else if (action === 'released') {
        const directory = path.join(root(), 'released');
        await fs.promises.mkdir(directory, { recursive: true });
        const error = await shell.openPath(directory);
        if (error) throw Error(error);
      }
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
        else if (action === 'desktop' || action === 'moveToDirectory') {
          let directory = app.getPath('desktop');
          if (action === 'moveToDirectory') {
            const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties: ['openDirectory'], title: 'Куда переместить файл' });
            if (picked.canceled || !picked.filePaths[0]) return { ok: true };
            directory = picked.filePaths[0];
          }
          const ids = new Set(Array.isArray(input.ids) ? input.ids.slice(0, 100) : [item.id]);
          const selection = ids.has(item.id) ? store.load().items.filter(entry => ids.has(entry.id)) : [item];
          for (const entry of selection) { store.exportTo(entry.id, directory, { copy: input.copy === true }); changed(); }
          if (!input.copy) sendReaction('take');
        }
        else if (action === 'move') { store.move(item.id, input.before); changed(); }
        else if (action === 'tags') { store.update(item.id, input.tags); changed(); }
        else if (action === 'take') {
          const taken = { ...item, path: file };
          changed();
          if (windows.has(BrowserWindow.fromWebContents(event.sender))) sendToChat(taken);
          sendReaction('attach');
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
    try {
      guard(event);
      if (pendingDrag) return;
      const ids = new Set(Array.isArray(request?.ids) ? request.ids.slice(0, 100) : [request]);
      const items = store.load().items.filter(item => ids.has(item.id));
      if (!items.length) throw Error('Чип не найден.');
      const files = items.map(item => store.file(item));
      if (files.some(file => !fs.existsSync(file))) throw Error('Файл на носителе не найден.');
      const picture = typeof request?.icon === 'string' && request.icon.length < 1_000_000 && request.icon.startsWith('data:image/png;base64,')
        ? nativeImage.createFromDataURL(request.icon) : null;
      const icon = picture && !picture.isEmpty() ? picture.resize({ width: 64, height: 64 })
        : nativeImage.createFromPath(path.join(__dirname, '../../assets/icons/tray.png'));
      pendingDrag = { sender: event.sender, items, files, onDestroyed: () => finishDrag() };
      nativeDragActive = true;
      event.sender.once('destroyed', pendingDrag.onDestroyed);
      if (process.platform === 'win32') {
        startDragWorker();
        if (!dragWorker) throw Error('Windows не смогла начать перенос.');
        const data = Buffer.from(JSON.stringify({ paths: files })).toString('base64');
        const outcome = await new Promise(resolve => {
          dragResponse = resolve;
          dragWorker.stdin.write(data + '\n');
        });
        if (outcome === 'Error') throw Error('Windows не смогла завершить перенос.');
        const [effect, copied] = outcome.split('|');
        finishDrag({ effect: effect.toLowerCase(), copy: copied === 'True' });
      } else {
        event.sender.startDrag({ file: files[0], files, icon });
        if (pendingDrag?.sender === event.sender) {
          dragTimeout = setTimeout(() => finishDrag(files.every(file => !fs.existsSync(file)) ? { effect: 'move' } : {}), 200);
        }
      }
    } catch (error) {
      const active = pendingDrag?.sender === event.sender;
      if (active) finishDrag();
      if (!event.sender.isDestroyed()) {
        event.sender.send('backpack:error', error.message);
        if (!active) event.sender.send('backpack:dragDone', 'Error');
      }
    }
  });
  ipcMain.on('backpack:dragFinish', (event, result) => {
    guard(event);
    if (process.platform !== 'win32' && pendingDrag?.sender === event.sender) finishDrag(result);
  });

  app.on('before-quit', () => dragWorker?.kill());

}
function finishDrag(result = {}) {
  const pending = pendingDrag;
  if (!pending) return;
  pending.sender.removeListener('destroyed', pending.onDestroyed);
  clearTimeout(dragTimeout);
  dragTimeout = null;
  pendingDrag = null;
  nativeDragActive = false;
  const effect = result?.effect === 'move' || result?.effect === 'copy' ? result.effect : 'none';
  try {
    if (effect !== 'none' && result?.copy !== true) {
      for (const [index, item] of pending.items.entries()) {
        if (fs.existsSync(pending.files[index])) store.remove(item.id);
        else store.forget(item.id);
      }
      changed();
    }
  } catch (error) {
    if (!pending.sender.isDestroyed()) pending.sender.send('backpack:error', error.message);
  }
  if (!pending.sender.isDestroyed()) pending.sender.send('backpack:dragDone', effect);
}
module.exports = { register, open, toggle, root, setRoot, ownsDrag, finishDrag };
