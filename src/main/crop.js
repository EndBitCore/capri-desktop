'use strict';
const path = require('node:path');
const { BrowserWindow, ipcMain, nativeImage } = require('electron');
const convert = require('./convert');
const config = require('./config');
const { resolveTheme, themeBg } = require('./themes');

async function choose(file) {
  const preview = nativeImage.createFromPath(file);
  if (preview.isEmpty()) throw new Error('Не удалось открыть изображение для обрезки');
  const theme = resolveTheme(config.load().theme);
  const win = new BrowserWindow({
    width: 900, height: 700, minWidth: 600, minHeight: 450, show: false, title: 'Capri // Обрезать',
    backgroundColor: themeBg(theme, '#10090d'), alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, '..', 'crop-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (rect) => { if (done) return; done = true; ipcMain.removeListener('crop:reply', reply); if (!win.isDestroyed()) win.close(); resolve(rect); };
    const reply = (event, rect) => {
      if (event.sender !== win.webContents) return;
      if (rect !== null && (![rect.x, rect.y, rect.width, rect.height].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) || rect.x + rect.width > 1.001 || rect.y + rect.height > 1.001)) return;
      finish(rect);
    };
    ipcMain.on('crop:reply', reply);
    win.once('closed', () => finish(null));
    win.webContents.once('did-finish-load', () => {
      win.webContents.send('crop:theme', theme);
      win.webContents.send('crop:image', preview.toDataURL());
      win.show();
    });
    win.loadURL('capri://app/src/renderer/crop.html').catch((err) => { finish(null); reject(err); });
  });
}
async function run(paths, { onProgress = () => {} } = {}) {
  const rect = await choose(paths[0]);
  if (!rect) return { ok: false, outs: [], errors: [{ file: paths[0], error: 'Отменено' }] };
  const outs = [], errors = [];
  for (let i = 0; i < paths.length; i++) {
    const file = paths[i];
    try {
      const size = nativeImage.createFromPath(file).getSize();
      if (!size.width || !size.height) throw new Error('Изображение не открывается');
      const out = await convert.cropFile(file, rect, size, (p) => onProgress({ pct: (i + p) / paths.length }));
      outs.push(out); onProgress({ pct: (i + 1) / paths.length, out });
    } catch (err) { errors.push({ file, error: err.message }); }
  }
  return { ok: outs.length > 0, outs, errors };
}
module.exports = { run };
