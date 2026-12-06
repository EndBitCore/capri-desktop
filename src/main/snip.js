'use strict';

const path = require('node:path');
const { BrowserWindow, ipcMain, screen, clipboard } = require('electron');

let deps;
let win = null;
let shot = null;
let display = null;
let opening = null;
let analysis = null;

function crop(rect) {
  if (!shot || !display || !rect || ![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite)) return null;
  const { width, height } = shot.getSize();
  const sx = width / display.bounds.width, sy = height / display.bounds.height;
  const x = Math.max(0, Math.min(width - 1, Math.round(rect.x * sx)));
  const y = Math.max(0, Math.min(height - 1, Math.round(rect.y * sy)));
  const w = Math.min(width - x, Math.round(rect.w * sx));
  const h = Math.min(height - y, Math.round(rect.h * sy));
  if (w < 8 || h < 8) return null;
  return shot.crop({ x, y, width: w, height: h });
}

function init(options) {
  deps = options;
  const own = event => win && !win.isDestroyed() && event.sender === win.webContents;
  ipcMain.on('snip:close', event => { if (own(event)) win.close(); });
  ipcMain.on('snip:cancel-analysis', event => { if (own(event)) analysis?.abort(); });
  ipcMain.handle('snip:copy', async (event, rect) => {
    if (!own(event)) return false;
    const image = crop(rect);
    if (!image) return false;
    await clipboard.writeImage(image);
    return true;
  });
  ipcMain.handle('snip:copy-text', async (event, text) => {
    if (!own(event) || typeof text !== 'string') return false;
    await clipboard.writeText(text.slice(0, 10000));
    return true;
  });
  ipcMain.handle('snip:chat', async (event, rect) => {
    if (!own(event)) return false;
    const image = crop(rect);
    if (!image) return false;
    await deps.chat(image);
    return true;
  });
  ipcMain.handle('snip:analyze', async (event, { rect, action, question } = {}) => {
    if (!own(event) || !['search', 'translate', 'explain', 'ask'].includes(action)) return { ok: false, error: 'Недопустимое действие.' };
    const image = crop(rect);
    if (!image) return { ok: false, error: 'Выделите область побольше.' };
    analysis?.abort();
    analysis = new AbortController();
    try { return await deps.analyze(image, action, String(question || '').slice(0, 500), analysis.signal); }
    catch (error) { return { ok: false, error: error.message || 'Не удалось разобрать область.' }; }
  });
}

async function launch(point) {
  if (deps.enabled?.() === false) return;
  if (win && !win.isDestroyed()) { win.focus(); return; }
  try {
    display = deps.displayAt(point);
    // The wheel has just closed. Capture before this window exists, so neither UI appears in the picture.
    await new Promise(resolve => setTimeout(resolve, 180));
    shot = await deps.capture(display);
    if (deps.enabled?.() === false) { shot = null; display = null; return; }
    const windows = deps.windows(display);
    const area = display.workArea;
    const workArea = { x: area.x - display.bounds.x, y: area.y - display.bounds.y, w: area.width, h: area.height };
    const bounds = display.bounds;
    win = new BrowserWindow({ ...bounds, show: false, frame: false, resizable: false, movable: false,
      skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#07050b',
      webPreferences: { preload: path.join(__dirname, '..', 'snip-preload.js'), contextIsolation: true, sandbox: true } });
    win.setMenu(null);
    win.on('closed', () => { analysis?.abort(); win = null; shot = null; display = null; });
    await win.loadURL('capri://app/src/renderer/snip.html');
    win.webContents.send('snip:init', { image: `data:image/jpeg;base64,${shot.toJPEG(86).toString('base64')}`,
      motion: deps.motion(), volume: deps.volume(), windows, workArea });
    win.show();
    win.focus();
  } catch (error) {
    console.warn('[capri] snip:', error);
    if (win && !win.isDestroyed()) win.close();
    shot = null; display = null;
  }
}

function open(point = screen.getCursorScreenPoint()) {
  if (opening) return opening;
  opening = launch(point).finally(() => { opening = null; });
  return opening;
}

function close() { analysis?.abort(); if (win && !win.isDestroyed()) win.close(); }

module.exports = { init, open, close };
