'use strict';
const path = require('node:path');
const { BrowserWindow, dialog, ipcMain, screen } = require('electron');
const { resolveTheme } = require('./themes');
const { convert, FORMATS, IMAGE_EXTENSIONS } = require('./wheel-convert');
const SIZE = 400;
let win = null;
let deps = null;
let ready = false;
let pending = null;
let converting = false;
let fileMode = false;
const actions = [
  { id: 'chat', label: 'ЧАТ', sub: 'CAPRI' },
  { id: 'backpack', label: 'ОТКРЫТЬ ЧИП', sub: 'ФАЙЛЫ' },
  { id: 'files', label: 'ПРОВОДНИК', sub: 'ФАЙЛЫ' },
  { id: 'browser', label: 'БРАУЗЕР', sub: 'WEB' },
  { id: 'snip', label: 'ВЗГЛЯД', sub: 'ОБЛАСТЬ' },
  { id: 'dictate', label: 'ДИКТОВКА', sub: 'ТЕКСТ' },
  { id: 'settings', label: 'НАСТРОЙКИ', sub: 'CAPRI' },
];
function create() {
  ready = false;
  win = new BrowserWindow({ width: SIZE, height: SIZE, show: false, frame: false, transparent: true,
    backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, title: 'Capri // Быстрое меню',
    webPreferences: { preload: path.join(__dirname, '..', 'wheel-preload.js'), autoplayPolicy: 'no-user-gesture-required', contextIsolation: true, sandbox: true } });
  win.setMenu(null);
  win.webContents.once('did-finish-load', () => { ready = true; if (pending) { const point = pending; pending = null; show(point); } });
  const panel = win;
  panel.on('blur', () => {
    if (!converting && !fileMode) setTimeout(() => { if (panel === win && !panel.isDestroyed() && !panel.isFocused() && !fileMode) requestClose(); }, 120);
  });
  win.on('closed', () => { win = null; ready = false; });
  win.loadURL('capri://app/src/renderer/wheel.html');
}
function show(point) {
  fileMode = false;
  const area = screen.getDisplayNearestPoint(point).workArea;
  win.setBounds({ x: Math.round(Math.max(area.x, Math.min(point.x - SIZE / 2, area.x + area.width - SIZE))),
    y: Math.round(Math.max(area.y, Math.min(point.y - SIZE / 2, area.y + area.height - SIZE))), width: SIZE, height: SIZE });
  win.show(); win.focus();
  const chipOpen = require('./backpack').visible();
  win.webContents.send('wheel:open', { actions: actions.filter(action => action.id !== 'snip' || deps.snipEnabled?.() !== false).map(action => action.id === 'backpack'
    ? { ...action, label: chipOpen ? 'ЗАКРЫТЬ ЧИП' : 'ОТКРЫТЬ ЧИП' } : action),
    lang: deps.lang(), theme: resolveTheme(deps.theme()), motion: deps.motion(), volume: deps.volume?.() ?? 0.6 });
}
function open(point = screen.getCursorScreenPoint()) {
  if (converting) return;
  if (!win || win.isDestroyed()) create();
  if (!ready) { pending = point; return; }
  if (win.isVisible()) { requestClose(); return; }
  show(point);
}
function hide() { pending = null; if (win && !win.isDestroyed()) win.hide(); }
function requestClose() { if (!converting && win?.isVisible()) win.webContents.send('wheel:close'); }

async function convertFromPicker(panel, format) {
  const ru = deps.lang() === 'ru';
  const zip = format === 'zip';
  const label = format.toUpperCase();
  const title = ru ? `Конвертация в ${label}` : `Convert to ${label}`;
  const failure = ru ? 'Не удалось обработать файлы' : 'Could not process the files';
  converting = true;
  try {
    const selection = await dialog.showOpenDialog(panel, {
      title: zip ? (ru ? 'Выберите файлы для ZIP-архива' : 'Choose files for the ZIP archive') : title,
      properties: ['openFile', 'multiSelections'],
      filters: zip ? undefined : [{ name: ru ? 'Изображения' : 'Images', extensions: IMAGE_EXTENSIONS }],
    });
    const files = selection.filePaths;
    if (selection.canceled || !files.length) return { canceled: true };
    let destination = path.dirname(files[0]);
    if (zip) {
      const archive = await dialog.showSaveDialog(panel, {
        title: ru ? 'Сохранить ZIP-архив' : 'Save ZIP archive',
        defaultPath: path.join(destination, `${ru ? 'Архив' : 'Archive'}.zip`),
        filters: [{ name: 'ZIP', extensions: ['zip'] }],
      });
      if (archive.canceled || !archive.filePath) return { canceled: true };
      destination = /\.zip$/i.test(archive.filePath) ? archive.filePath : `${archive.filePath}.zip`;
    }
    const { written, failed } = await convert(files, format, destination);
    if (failed.length && !panel.isDestroyed()) {
      await dialog.showMessageBox(panel, {
        type: 'warning', title, message: failure,
        detail: failed.slice(0, 5).map(({ file, error }) => `${path.basename(file)}\n${error}`).join('\n\n').slice(0, 2000),
      });
    }
    return { written: written.length, failed: failed.length };
  } catch (error) {
    if (!panel.isDestroyed()) await dialog.showMessageBox(panel, { type: 'error', title, message: failure, detail: error.message });
    return { written: 0, failed: 1 };
  } finally {
    converting = false;
  }
}

function init(d) {
  deps = d;
  ipcMain.on('wheel:hide', event => { if (!converting && event.sender === win?.webContents) hide(); });
  ipcMain.on('wheel:file-mode', (event, enabled) => { if (event.sender === win?.webContents) fileMode = Boolean(enabled); });
  ipcMain.handle('wheel:run', (event, id) => {
    if (converting || event.sender !== win?.webContents || !win.isVisible() || !actions.some(action => action.id === id && (id !== 'snip' || deps.snipEnabled?.() !== false))) return false;
    hide(); deps.run(id); return true;
  });
  ipcMain.handle('wheel:convert', (event, format) => {
    if (converting || event.sender !== win?.webContents || !win.isVisible() || !FORMATS.includes(format)) return { canceled: true };
    return convertFromPicker(win, format);
  });
}
module.exports = { init, open, hide };
