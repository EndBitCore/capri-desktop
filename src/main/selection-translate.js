'use strict';
const path = require('node:path');
const { BrowserWindow, ipcMain, screen } = require('electron');

let deps;
let window = null;
let loading = null;
let active = null;
let timer = null;
let expiry = null;
let version = 0;
let busy = false;
let probeInFlight = null;
const SIZE = 32;

function init(options) {
  deps = options;
  ipcMain.on('selection-translate:run', async event => {
    if (!active || busy || event.sender !== window?.webContents) return;
    const rect = window.getBounds();
    const source = { ...active, effectOrigin: {x:rect.x+rect.width/2,y:rect.y+rect.height/2} };
    active = source;
    busy = true;
    clearTimeout(expiry);
    window.webContents.send('selection-translate:busy', true);
    let success = false;
    try {
      success = (await deps.translate(source))?.ok !== false;
    } catch (error) {
      console.warn('[selection-translate]', error.message);
    } finally {
      busy = false;
      if (active === source) {
        if (success) dismiss();
        else {
          window.webContents.send('selection-translate:busy', false);
          window.webContents.send('selection-translate:error');
          expiry = setTimeout(dismiss, 8000);
          expiry.unref?.();
        }
      }
    }
  });
}

function contains(point) {
  if (!window || window.isDestroyed() || !window.isVisible()) return false;
  const at = screen.screenToDipPoint(point);
  const rect = window.getBounds();
  return at.x >= rect.x && at.x < rect.x + rect.width && at.y >= rect.y && at.y < rect.y + rect.height;
}

function dismiss() {
  ++version;
  clearTimeout(timer);
  clearTimeout(expiry);
  active = null;
  if (window && !window.isDestroyed()) window.hide();
}

function pointerDown(point) {
  if (!contains(point)) dismiss();
}

function foregroundChanged(id) {
  if (id && active && String(id) !== String(active.sourceWindow)) dismiss();
}

async function ready() {
  if (window && !window.isDestroyed()) return loading;
  const panel = new BrowserWindow({
    width: SIZE, height: SIZE, show: false, frame: false, transparent: true,
    backgroundColor: '#00000000', hasShadow: false, resizable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, title: 'Capri // Перевести',
    webPreferences: {
      preload: path.join(__dirname, '..', 'selection-translate-preload.js'),
      contextIsolation: true, sandbox: true,
    },
  });
  window = panel;
  panel.setMenu(null);
  panel.setAlwaysOnTop(true, 'screen-saver', 1);
  panel.on('closed', () => { if (window === panel) { window = null; loading = null; active = null; } });
  loading = panel.loadURL('capri://app/src/renderer/selection-translate.html').catch(error => {
    if (!panel.isDestroyed()) panel.close();
    throw error;
  });
  return loading;
}

function position(info, point) {
  const valid = [info.right, info.y].every(Number.isFinite);
  const at = screen.screenToDipPoint(valid ? { x: info.right, y: info.y } : point);
  const area = screen.getDisplayNearestPoint(at).workArea;
  return {
    x: Math.round(Math.max(area.x, Math.min(at.x + 7, area.x + area.width - SIZE))),
    y: Math.round(Math.max(area.y, Math.min(at.y - SIZE - 4, area.y + area.height - SIZE))),
    width: SIZE, height: SIZE,
  };
}

async function inspect(point, start, ticket) {
  if (!deps?.enabled() || busy || version !== ticket) return;
  const sourceWindow = await deps.foreground();
  if (!sourceWindow || deps.isOwnWindow(sourceWindow) || version !== ticket) return;
  const info = await deps.selectionBounds(point);
  if (version !== ticket || !deps.enabled()) return;
  if (String(await deps.foreground()) !== String(sourceWindow) || version !== ticket) return;
  if (!info?.selected) {
    // Chromium and some other providers do not expose a TextPattern selection.
    // Only probe the clipboard after an explicit selection gesture in a text control.
    if (!info?.textContext || !deps.probeSelection) return;
    await waitForProbe();
    if (version !== ticket || !deps.enabled()) return;
    const probe = Promise.resolve().then(() => deps.probeSelection(sourceWindow));
    probeInFlight = probe;
    let found;
    try { found = await probe; } finally { if (probeInFlight === probe) probeInFlight = null; }
    if (!found || version !== ticket || !deps.enabled()) return;
    if (String(await deps.foreground()) !== String(sourceWindow)) return;
  }
  const fallback = start ? { x:Math.max(point.x,start.x), y:Math.min(point.y,start.y) } : point;
  const rect = position(info || {}, fallback);
  const anchor = Number.isFinite(info?.right) && Number.isFinite(info?.y)
    ? screen.screenToDipPoint({ x: info.right, y: info.y }) : screen.screenToDipPoint(fallback);
  await ready();
  if (version !== ticket || !deps.enabled() || !window || window.isDestroyed()) return;
  if (String(await deps.foreground()) !== String(sourceWindow) || version !== ticket) return;
  const selectionBottom = Number.isFinite(info?.bottom) && Number.isFinite(info?.right)
    ? screen.screenToDipPoint({ x: info.right, y: info.bottom }).y : anchor.y;
  active = { sourceWindow, selectionAnchor: anchor, selectionBottom };
  window.setBounds(rect);
  window.webContents.send('selection-translate:busy', false);
  window.showInactive();
  window.moveTop();
  expiry = setTimeout(dismiss, 18000);
  expiry.unref?.();
}

function selection(point, start) {
  if (!deps?.enabled() || busy || contains(point)) return;
  dismiss();
  const ticket = version;
  timer = setTimeout(() => inspect(point, start, ticket).catch(() => {}), 125);
  timer.unref?.();
}

function waitForProbe() { return probeInFlight?.catch(() => {}) || Promise.resolve(); }

function stop() {
  dismiss();
  if (window && !window.isDestroyed()) window.close();
}

module.exports = { init, selection, pointerDown, foregroundChanged, dismiss, stop, position, waitForProbe,
  current: sourceWindow => active && String(active.sourceWindow) === String(sourceWindow) ? { ...active } : null };
