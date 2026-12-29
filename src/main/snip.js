'use strict';

const path = require('node:path');
const { BrowserWindow, ipcMain, screen, clipboard } = require('electron');

let deps;
let win = null;
let shot = null;
let selection = null;
let display = null;
let opening = null;
let analysis = null;
let closing = false;
let closeTimer = null;
let detached = false;
let openingLink = null;
let pendingCapture = null;

async function captureSelection(restore = true) {
  if (detached) return shot;
  const current = win, target = display;
  if (pendingCapture?.window === current) return pendingCapture.result;

  const visible = current.isVisible();
  if (visible) current.hide();
  const result = Promise.resolve().then(async () => {
    try {
      // Let the desktop compositor remove the selection frame before taking the shot.
      if (visible) await new Promise(resolve => setTimeout(resolve, 120));
      if (current !== win || current.isDestroyed() || closing) return null;
      return await deps.capture(target);
    } finally {
      if (pendingCapture?.window === current) pendingCapture = null;
      if (visible && restore && current === win && !current.isDestroyed() && !closing) current.show();
    }
  });
  pendingCapture = { window: current, result };
  return result;
}

async function detach(requestedHeight) {
  if (detached || !win || win.isDestroyed()) return;
  detached = true;
  const current = win, area = display.workArea;
  const width = Math.min(576, area.width - 24);
  const height = Math.min(Math.max(290, Number(requestedHeight) || 420), 560, area.height - 24);
  if (current.isVisible()) current.hide();
  current.setMovable(true);
  current.setResizable(true);
  current.setAlwaysOnTop(false);
  current.setSkipTaskbar(false);
  current.setBounds({ x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2), width, height });
  current.webContents.send('snip:detached');
  current.show(); current.focus(); current.webContents.send('snip:result-visible');
}

function crop(rect, snapshot, targetDisplay) {
  if (!snapshot || !targetDisplay || !rect || ![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite)) return null;
  const { width, height } = snapshot.getSize();
  const sx = width / targetDisplay.bounds.width, sy = height / targetDisplay.bounds.height;
  const x = Math.max(0, Math.min(width - 1, Math.round(rect.x * sx)));
  const y = Math.max(0, Math.min(height - 1, Math.round(rect.y * sy)));
  const w = Math.min(width - x, Math.round(rect.w * sx));
  const h = Math.min(height - y, Math.round(rect.h * sy));
  if (w < 8 || h < 8) return null;
  return snapshot.crop({ x, y, width: w, height: h });
}

function init(options) {
  deps = options;
  const own = event => win && !win.isDestroyed() && event.sender === win.webContents;
  ipcMain.on('snip:close', event => { if (own(event)) win.close(); });
  ipcMain.on('snip:closed-ready', event => { if (own(event) && closing) win.destroy(); });
  ipcMain.on('snip:cancel-analysis', event => { if (own(event)) analysis?.abort(); });
  ipcMain.handle('snip:detach', (event, height) => { if (own(event) && deps.resultWindow !== false) return detach(height); });
  let resizeTimer;
  ipcMain.handle('snip:expand', (event, expanded) => {
    if (!own(event) || !detached) return;
    clearInterval(resizeTimer);
    const target = win, from = target.getBounds(), area = display.workArea;
    const height = Math.min(area.height - 24, expanded ? 750 : 420);
    const width = Math.min(area.width - 24, expanded ? 864 : 576);
    const end = { x: Math.max(area.x + 12, Math.min(from.x, area.x + area.width - width - 12)),
      y: Math.max(area.y + 12, Math.min(from.y, area.y + area.height - height - 12)), width, height };
    const started = Date.now(), duration = deps.motion() === 'reduced' ? 0 : 240;
    resizeTimer = setInterval(() => {
      if (target.isDestroyed() || closing) { clearInterval(resizeTimer); return; }
      const progress = duration ? Math.min(1, (Date.now() - started) / duration) : 1;
      const amount = 1 - Math.pow(1 - progress, 3);
      target.setBounds(Object.fromEntries(Object.keys(end).map(key => [key, Math.round(from[key] + (end[key] - from[key]) * amount)])));
      if (progress === 1) clearInterval(resizeTimer);
    }, 16);
  });
  ipcMain.on('snip:restart', event => {
    if (!own(event)) return;
    const point = screen.getCursorScreenPoint(), current = win;
    current.once('closed', () => open(point));
    current.close();
  });
  ipcMain.handle('snip:open-url', async (event, url) => {
    if (!own(event) || closing || openingLink === win) return false;
    let parsed;
    try { parsed = new URL(String(url || '')); } catch { return false; }
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const current = win;
    openingLink = current;
    const from = true;
    const controller = new AbortController();
    const cancelled = () => controller.abort();
    current.once('closed', cancelled);
    try {
      await deps.openUrl(parsed.href, from, controller.signal);
      if (!own(event)) return false;
      current.close();
      return true;
    } finally {
      current.removeListener('closed', cancelled);
      if (openingLink === current) openingLink = null;
    }
  });
  ipcMain.handle('snip:copy', async (event, rect) => {
    if (!own(event)) return false;
    const target = display, snapshot = await captureSelection();
    if (!own(event)) return false;
    const image = crop(rect, snapshot, target);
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
    const target = display, snapshot = await captureSelection();
    if (!own(event)) return false;
    const image = crop(rect, snapshot, target);
    if (!image) return false;
    await deps.chat(image);
    return true;
  });
  ipcMain.handle('snip:analyze', async (event, { rect, action, question } = {}) => {
    if (!own(event) || !['search', 'translate', 'explain', 'ask'].includes(action)) return { ok: false, error: 'Недопустимое действие.' };
    const key = JSON.stringify([action, rect?.x, rect?.y, rect?.w, rect?.h, question]);
    if (analysis?.key === key) return { ok: false, error: 'Действие уже выполняется.' };
    analysis?.abort();
    const controller = analysis = new AbortController();
    controller.key = key;
    const hideForResult = action === 'translate' && !detached && deps.resultWindow !== false;
    let hiddenForSearch = false;
    try {
      const target = display, snapshot = await captureSelection(!hideForResult);
      if (!own(event) || controller.signal.aborted) return { ok: false, error: 'Отменено.' };
      const image = crop(rect, snapshot, target);
      if (!image) return { ok: false, error: 'Выделите область побольше.' };
      const currentSelection = detached && selection ? selection : {};
      if (hideForResult) {
        shot = snapshot;
        selection = currentSelection;
        await detach(310);
        controller.signal.throwIfAborted();
      }
      // Capture first. Lens may take seconds to upload, and the overlay is topmost.
      if (action === 'search') {
        win.hide();
        hiddenForSearch = true;
      }
      const result = await deps.analyze(image, action, String(question || '').slice(0, 500), controller.signal, currentSelection);
      if (!own(event) || controller.signal.aborted) return { ok: false, error: 'Отменено.' };
      if (hiddenForSearch && result?.ok && result.opened) {
        hiddenForSearch = false;
        win.close();
        return result;
      }
      shot = snapshot;
      selection = currentSelection;
      return result;
    }
    catch (error) { return { ok: false, error: error.message || 'Не удалось разобрать область.' }; }
    finally {
      if (analysis === controller) {
        analysis = null;
        if ((hiddenForSearch || hideForResult && !detached) && own(event) && !closing && !controller.signal.aborted) {
          win.show();
          win.focus();
        }
      }
    }
  });
}

async function launch(point, initialMode) {
  if (deps.enabled?.() === false) return;
  if (win && !win.isDestroyed()) {
    if (pendingCapture?.window === win || analysis && !win.isVisible()) return;
    if (!detached && !closing && win.isVisible()) { win.focus(); return; }
    win.destroy();
  }
  try {
    display = deps.displayAt(point);
    detached = false;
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
    win.on('close', event => {
      analysis?.abort();
      if (!win.isVisible() || deps.motion() === 'reduced') return;
      event.preventDefault();
      if (closing) return;
      closing = true;
      const target = win;
      target.setIgnoreMouseEvents(true);
      target.webContents.send('snip:leaving');
      closeTimer = setTimeout(() => { if (!target.isDestroyed()) target.destroy(); }, detached ? 850 : 230);
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); close(); }
    });
    win.on('closed', () => { clearTimeout(closeTimer); closing = false; analysis?.abort(); win = null; shot = null; selection = null; display = null; });
    await win.loadURL('capri://app/src/renderer/snip.html');
    win.webContents.send('snip:init', {
      motion: deps.motion(), volume: deps.volume(), windows, workArea, initialMode });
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

function open(point = screen.getCursorScreenPoint(), initialMode = 'rect') {
  if (opening) return opening;
  opening = launch(point, initialMode).finally(() => { opening = null; });
  return opening;
}

function close() { analysis?.abort(); if (win && !win.isDestroyed()) win.close(); }

function active() { return Boolean(!detached && win && !win.isDestroyed() && win.isVisible()); }

module.exports = { init, open, close, active };
