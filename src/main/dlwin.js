'use strict';

// Her setup window: what she needs to think, hear and talk on this PC, what's there, and a button to download
// what isn't (downloads.js). Opens by itself at a launch that finds her brain missing, and from her menu.

const path = require('node:path');
const { BrowserWindow, ipcMain, shell } = require('electron');
const config = require('./config');
const downloads = require('./downloads');
const sibling = require('./sibling');
const { resolveTheme } = require('./themes');

let win = null;
let inUse = () => []; // the ids she's using right now (main.js): her brain and her ears

function state(resolveLang) {
  const used = inUse();
  const cfg = config.load();
  return { lang: resolveLang(cfg.lang), theme: resolveTheme(cfg.theme), items: downloads.list().map((i) => ({ ...i, inUse: used.includes(i.id) })), root: sibling.root(), provider: cfg.provider };
}

/** A download going on elsewhere (her own setup at launch): the window shows it too. */
function progress(p) {
  if (win && !win.isDestroyed()) win.webContents.send('dl:progress', p);
}

function register({ resolveLang, updateConfig, onInstalled, using }) {
  if (using) inUse = using;
  ipcMain.handle('dl:state', () => state(resolveLang));
  ipcMain.handle('dl:remove', (_e, id) => {
    try {
      downloads.remove(id, inUse());
      onInstalled?.(id);
      return { ok: true, ...state(resolveLang) };
    } catch (err) {
      return { ok: false, error: err.message, ...state(resolveLang) };
    }
  });
  ipcMain.handle('dl:install', async (_e, id) => {
    try {
      await downloads.install(id, (p) => win?.webContents.send('dl:progress', p));
      // her brain is there now: she talks with it
      const item = downloads.ITEMS.find((i) => i.id === id);
      if (item?.group === 'brain' && sibling.brain() && config.load().provider === 'capri') updateConfig({ brainAdopted: true });
      onInstalled?.(id);
      return { ok: true, ...state(resolveLang) };
    } catch (err) {
      return { ok: false, error: err.message, cancelled: err.name === 'AbortError' || /abort/i.test(err.message), ...state(resolveLang) };
    }
  });
  ipcMain.on('dl:cancel', () => downloads.cancel());
  ipcMain.on('dl:folder', () => shell.openPath(sibling.root()));
  ipcMain.on('dl:later', () => {
    config.save({ setupSeen: true });
    win?.close();
  });
}

function open() {
  if (win && !win.isDestroyed()) {
    win.show();
    win.focus();
    return;
  }
  win = new BrowserWindow({
    width: 620, height: 780, minWidth: 480, minHeight: 520, title: 'Capri', backgroundColor: '#00000000', frame: false, transparent: true, autoHideMenuBar: true,
    icon: path.join(__dirname, '..', '..', 'assets', 'icons', process.platform === 'win32' ? 'capri.ico' : 'capri.png'), // her icon on the taskbar
    webPreferences: { preload: path.join(__dirname, '..', 'dl-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenu(null);
  win.loadURL('capri://app/src/renderer/downloads.html');
  win.on('closed', () => { win = null; });
}

function changed() {
  if (win && !win.isDestroyed()) win.webContents.send('dl:changed', { theme: resolveTheme(config.load().theme) });
}

module.exports = { register, open, progress, changed };
