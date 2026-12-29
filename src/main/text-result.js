'use strict';
const { uiLanguage } = require('./ui-language');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const { writeClipboardText } = require('./pctools');

let panel = null;
let currentText = '';
let registered = false;
let arrivalEffect = null;
let quitting = false;

function register() {
  if (registered) return;
  registered = true;
  app.on('before-quit', () => { quitting = true; });
  ipcMain.handle('text-result:copy', event => {
    if (!panel || event.sender !== panel.webContents) return false;
    return writeClipboardText(currentText);
  });
  ipcMain.on('text-result:close', event => {
    if (panel && event.sender === panel.webContents) panel.destroy();
  });
}

function placement({ anchor, bottom, text }) {
  const at = anchor || screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(at).workArea;
  const width = Math.min(576, area.width - 16);
  const columns = Math.max(12, Math.floor((width - 100) / 8.5));
  const lines = String(text).split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / columns)), 0);
  const height = Math.min(420, area.height - 16, Math.max(196, 196 + lines * 24));
  const below = (Number.isFinite(bottom) ? bottom : at.y) + 10;
  const top = below + height <= area.y + area.height - 8 ? below : at.y - height - 10;
  return {
    x: Math.round(Math.max(area.x + 8, Math.min(at.x - width / 2, area.x + area.width - width - 8))),
    y: Math.round(Math.max(area.y + 8, Math.min(top, area.y + area.height - height - 8))),
    width, height,
  };
}

async function show(result) {
  register();
  if (panel && !panel.isDestroyed()) panel.destroy();
  const window = new BrowserWindow({
    ...placement(result), show: false, frame: false, transparent: true,
    backgroundColor: '#00000000', hasShadow: false, resizable: false,
    alwaysOnTop: true, skipTaskbar: true, title: 'Capri // Результат',
    webPreferences: {
      preload: path.join(__dirname, '..', 'text-result-preload.js'),
      contextIsolation: true, sandbox: true,
    },
  });
  panel = window;
  currentText = result.error ? '' : result.text;
  window.setMenu(null);
  window.setAlwaysOnTop(true, 'screen-saver', 1);
  let closeTimer;
  window.on('close', event => {
    if (quitting || !window.isVisible()) return;
    event.preventDefault();
    if (closeTimer) return;
    window.webContents.send('text-result:shut');
    closeTimer = setTimeout(() => { if (!window.isDestroyed()) window.destroy(); }, 600);
  });
  window.on('closed', () => {
    clearTimeout(closeTimer);
    if (panel === window) { panel = null; currentText = ''; }
  });
  try {
    await window.loadURL('capri://app/src/renderer/text-result.html?lang='+uiLanguage());
    if (panel !== window || window.isDestroyed()) return;
    if (result.effectOrigin && arrivalEffect && result.motion !== 'reduced') {
      const rect = window.getBounds();
      await arrivalEffect(result.effectOrigin, {x:rect.x+rect.width/2,y:rect.y+28});
      if (panel !== window || window.isDestroyed()) return;
    }
    window.showInactive();
    window.webContents.send('text-result:show', { uiLang: uiLanguage(), text: result.text, mode: result.mode, lang: result.lang, sourceLang: result.sourceLang, motion: result.motion, error: result.error });
    window.moveTop();
  } catch (error) {
    if (!window.isDestroyed()) window.close();
    throw error;
  }
}

module.exports = { show, placement, configure: options => { arrivalEffect = options.arrivalEffect; } };
