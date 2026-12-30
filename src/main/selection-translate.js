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
let inspection = null;
let clipboardProbe = null;
let tab = null;
const SIZE = 32;

function init(options) {
  deps = options;
  ipcMain.on('selection-translate:run', async event => {
    if (!active || busy || event.sender !== window?.webContents || !window.isVisible() || !deps.enabled()) return;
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
  if (tab) {
    tab.parent.off('blur', dismiss);
    tab.wc.off('blur', dismiss);
    tab.wc.off('did-start-navigation', dismiss);
    tab.wc.off('destroyed', dismiss);
    tab = null;
  }
  clearTimeout(timer);
  clearTimeout(expiry);
  active = null;
  if (window && !window.isDestroyed()) window.hide();
}

function pointerDown(point) {
  if (!contains(point)) dismiss();
}

function foregroundChanged(id) {
  if (tab && tab.focused()) return;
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

async function inspect(point, start, ticket, origin) {
  if (!deps?.enabled() || busy || version !== ticket) return;
  const sourceWindow = origin?.sourceWindow ?? await deps.foreground();
  const focused = async () => origin ? origin.focused() : String(await deps.foreground()) === String(sourceWindow);
  if (!sourceWindow || deps.isOwnWindow(sourceWindow) || version !== ticket) return;
  const browser = deps.isBrowserWindow?.(sourceWindow);
  let direct;
  if (origin) {
    if (!origin.focused()) return;
    direct = await origin.read();
    if (!direct?.selected || version !== ticket) return;
  } else if (browser && deps.browserSelection) {
    try { direct = await deps.browserSelection(); } catch { /* use Windows accessibility */ }
    if (version !== ticket || (direct && !direct.selected)) return;
  }
  const info = direct || await deps.selectionBounds(point, false, { readText: true });
  if (version !== ticket || !deps.enabled()) return;
  if (!await focused() || version !== ticket) return;
  if (info?.password) return;
  let selectedText = info?.text;
  if (!info?.selected) {
    // Chromium can omit the selected range. Confirm the copy locally before showing the button.
    const dragged = start && Math.abs(start.x - point.x) + Math.abs(start.y - point.y) > 5;
    // The watcher also reports double-clicks and keyboard selection without a drag.
    if (!(browser || info?.browserContext || (dragged && info?.textContext)) || !deps.probeSelection) return;
    const probe = Promise.resolve().then(() => deps.probeSelection(sourceWindow, () => version === ticket && deps.enabled()));
    clipboardProbe = probe;
    let found;
    try { found = await probe; }
    finally { clipboardProbe = null; }
    if (!found || version !== ticket || !deps.enabled()) return;
    if (typeof found === 'string') selectedText = found;
  }
  const fallback = start ? { x:Math.max(point.x,start.x), y:Math.min(point.y,start.y) } : point;
  const rect = position(info || {}, fallback);
  const anchor = Number.isFinite(info?.right) && Number.isFinite(info?.y)
    ? screen.screenToDipPoint({ x: info.right, y: info.y }) : screen.screenToDipPoint(fallback);
  if (!await focused() || version !== ticket) return;
  const selectionBottom = Number.isFinite(info?.bottom) && Number.isFinite(info?.right)
    ? screen.screenToDipPoint({ x: info.right, y: info.bottom }).y : anchor.y;
  const source = { sourceWindow, selectionAnchor: anchor, selectionBottom, selectedText, sourceControlId: info?.controlId };
  active = source;
  expiry = setTimeout(dismiss, 18000);
  expiry.unref?.();
  await ready();
  if (active !== source || version !== ticket || !deps.enabled() || !window || window.isDestroyed()) return;
  if (!await focused() || active !== source) return;
  window.setBounds(rect);
  window.webContents.send('selection-translate:busy', false);
  window.showInactive();
  window.moveTop();
}

function selection(point, start, origin = null) {
  if (!deps?.enabled() || busy || contains(point)) return;
  // The same gesture can also arrive a few ms later from the Windows watcher.
  if (!origin && tab?.focused()) return;
  dismiss();
  if (origin) {
    tab = origin;
    tab.parent.once('blur', dismiss);
    tab.wc.once('blur', dismiss);
    tab.wc.once('did-start-navigation', dismiss);
    tab.wc.once('destroyed', dismiss);
  }
  const ticket = version;
  timer = setTimeout(async () => {
    while (inspection) await inspection;
    if (version !== ticket) return;
    const current = inspect(point, start, ticket, origin).catch(error => {
      console.warn('[selection-translate]', error.message);
    });
    inspection = current;
    await current;
    if (inspection === current) inspection = null;
    if (version === ticket && !active && origin) dismiss();
  }, 125);
  timer.unref?.();
}


function stop() {
  dismiss();
  if (window && !window.isDestroyed()) window.close();
}

module.exports = { init, selection, pointerDown, foregroundChanged, dismiss, stop, position,
  waitForProbe: () => clipboardProbe?.catch(() => {}),
  current: sourceWindow => active && String(active.sourceWindow) === String(sourceWindow) ? { ...active } : null };
