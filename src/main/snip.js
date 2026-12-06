'use strict';

const path = require('node:path');
const { BrowserWindow, ipcMain, screen, clipboard } = require('electron');

let deps;
let win = null;
let shot = null;
let display = null;
let opening = null;
let analysis = null;
let closing = false;
let closeTimer = null;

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
    shot = await deps.capture(display);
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
    shot = await deps.capture(display);
    if (!own(event)) return false;
    const image = crop(rect);
    if (!image) return false;
    await deps.chat(image);
    return true;
  });
  ipcMain.handle('snip:analyze', async (event, { rect, action, question } = {}) => {
    if (!own(event) || !['search', 'translate', 'explain', 'ask'].includes(action)) return { ok: false, error: 'Недопустимое действие.' };
    analysis?.abort();
    const controller = analysis = new AbortController();
    try {
      shot = await deps.capture(display);
      if (!own(event) || controller.signal.aborted) return { ok: false, error: 'Отменено.' };
      const image = crop(rect);
      if (!image) return { ok: false, error: 'Выделите область побольше.' };
      return await deps.analyze(image, action, String(question || '').slice(0, 500), controller.signal);
    }
    catch (error) { return { ok: false, error: error.message || 'Не удалось разобрать область.' }; }
  });
}

async function launch(point) {
  if (deps.enabled?.() === false) return;
  if (win && !win.isDestroyed()) { win.focus(); return; }
  try {
    display = deps.displayAt(point);
    const windows = deps.windows(display);
    const area = display.workArea;
    const workArea = { x: area.x - display.bounds.x, y: area.y - display.bounds.y, w: area.width, h: area.height };
    const bounds = display.bounds;
    win = new BrowserWindow({ ...bounds, show: false, frame: false, thickFrame: false, hasShadow: false,
      resizable: false, movable: false, enableLargerThanScreen: true,
      skipTaskbar: true, alwaysOnTop: true, transparent: true, backgroundColor: '#00000000',
      webPreferences: { preload: path.join(__dirname, '..', 'snip-preload.js'), backgroundThrottling: false, contextIsolation: true, sandbox: true } });
    win.setMenu(null);
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setContentProtection(true);
    win.on('close', event => {
      analysis?.abort();
      if (!win.isVisible() || deps.motion() === 'reduced') return;
      event.preventDefault();
      if (closing) return;
      closing = true;
      const target = win;
      target.setIgnoreMouseEvents(true);
      target.webContents.send('snip:leaving');
      closeTimer = setTimeout(() => { if (!target.isDestroyed()) target.destroy(); }, 230);
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); close(); }
    });
    win.on('closed', () => { clearTimeout(closeTimer); closing = false; analysis?.abort(); win = null; shot = null; display = null; });
    await win.loadURL('capri://app/src/renderer/snip.html');
    win.webContents.send('snip:init', {
      motion: deps.motion(), volume: deps.volume(), windows, workArea });
    await win.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    if (deps.enabled?.() === false) { close(); return; }
    win.show();
    win.setBounds(bounds);
    win.moveTop();
    win.focus();
    win.webContents.send('snip:reveal');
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

function active() { return Boolean(win && !win.isDestroyed() && win.isVisible()); }

module.exports = { init, open, close, active };
