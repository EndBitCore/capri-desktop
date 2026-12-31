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
let sourceWindow = 0;
let sourcePoint = null;
let sourceSelection = null;
let opening = 0;
let closeTimer;
let readyTimer;
let preparing = false;
function clearTimers() {
  clearTimeout(closeTimer);
  clearTimeout(readyTimer);
  closeTimer = readyTimer = null;
}
function discard(panel) {
  if (win !== panel) return;
  hide();
  if (!panel.isDestroyed()) panel.destroy();
}
const actions = [
  { id: 'auto-layout', label: 'АВТОМАТИЧЕСКАЯ', sub: 'РАСКЛАДКА' },
  { id: 'translator', label: 'ПЕРЕВОДЧИК', sub: 'ИИ' },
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
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  win.webContents.once('did-finish-load', () => { ready = true; if (pending) { const point = pending; pending = null; show(point); } });
  const panel = win;
  panel.on('blur', () => {
    if (!converting) setTimeout(() => { if (panel === win && !panel.isDestroyed() && !panel.isFocused() && !converting) requestClose(); }, 120);
  });
  panel.on('unresponsive', () => { if (!converting) discard(panel); });
  panel.webContents.on('render-process-gone', () => discard(panel));
  panel.on('closed', () => {
    if (win !== panel) return;
    clearTimers();
    ++opening;
    win = null;
    ready = preparing = false;
    pending = null;
  });
  panel.loadURL('capri://app/src/renderer/wheel.html').catch(() => discard(panel));
}
async function show(point) {
  const ticket = ++opening;
  const panel = win;
  preparing = true;
  let deadline;
  let target = 0, selection;
  const capture = async () => {
    const handle = await deps.sourceWindow?.();
    if (!preparing || ticket !== opening) return;
    target = handle || 0;
    return deps.captureSelection?.(target, () => preparing && ticket === opening);
  };
  try {
    selection = await Promise.race([capture().catch(()=>null),
      new Promise(resolve=>{ deadline = setTimeout(resolve, 450, null); })]);
  } finally {
    clearTimeout(deadline);
    if (ticket === opening) preparing = false;
  }
  if (ticket !== opening || panel !== win || panel.isDestroyed()) return;
  sourceWindow = target || 0;
  sourcePoint = { ...point };
  sourceSelection = selection || deps.selection?.(target);
  deps.onOpen?.();
  const area = screen.getDisplayNearestPoint(point).workArea;
  const width = Math.min(area.width, 1152);
  const height = Math.min(area.height, 576);
  const x = Math.max(area.x, Math.min(point.x - 450, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(point.y - 260, area.y + area.height - height));
  win.setBounds({x,y,width,height});
  readyTimer = setTimeout(() => discard(panel), 1800);
  win.show(); win.focus();
  raise();
  win.webContents.send('wheel:open', {
    ticket, origin: { x: point.x - x, y: point.y - y },
    actions: actions.filter(action => action.id !== 'snip' || deps.snipEnabled?.() !== false)
      .map(action => {
        if (action.id === 'auto-layout') return {...action, enabled: deps.automaticLayout?.() === true};
        if (action.id === 'dictate') return {...action, enabled: deps.dictationActive?.() === true};
        return action;
      }),
    lang: deps.lang(), theme: resolveTheme(deps.theme()), motion: deps.motion(), volume: deps.volume?.() ?? 0.6 });
}
function open(point = screen.getCursorScreenPoint()) {
  if (converting) return;
  if (preparing || pending) { hide(); return; }
  if (!win || win.isDestroyed()) create();
  if (!ready) { pending = point; return; }
  if (win.isVisible()) { requestClose(); return; }
  show(point);
}
function raise() { if (win?.isVisible() && !win.isDestroyed()) win.moveTop(); }
function hide() {
  ++opening;
  clearTimers();
  preparing = false;
  pending = null;
  if (win && !win.isDestroyed()) win.hide();
}
function requestClose() {
  if (converting || !win?.isVisible() || closeTimer) return;
  const panel = win;
  closeTimer = setTimeout(() => discard(panel), 500);
  panel.webContents.send('wheel:close');
}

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
  ipcMain.on('wheel:shown', (event,ticket) => {
    if (event.sender === win?.webContents && ticket === opening) clearTimeout(readyTimer);
  });
  ipcMain.on('wheel:hide', event => { if (!converting && event.sender === win?.webContents) hide(); });
  ipcMain.handle('wheel:run', (event, id) => {
    if (converting || event.sender !== win?.webContents || !win.isVisible()) return false;
    const edit = /^text:(fix|improve|reply|rephrase|natural|business|short|expand|layout|translate:(?:en|ru|de|fr|es|zh|ja))$/.exec(id);
    if (!edit && !['backpack', 'snip-translate'].includes(id) && !actions.some(a => a.id === id && id !== 'translator')) return false;
    if (['snip', 'snip-translate'].includes(id) && deps.snipEnabled?.() === false) return false;
    hide();
    deps.run(id, sourceWindow, sourcePoint, sourceSelection);
    return true;
  });
  ipcMain.handle('wheel:convert', (event, format) => {
    if (converting || event.sender !== win?.webContents || !win.isVisible() || !FORMATS.includes(format)) return { canceled: true };
    return convertFromPicker(win, format);
  });
}
module.exports = { init, open, hide, raise, visible: () => Boolean(win && !win.isDestroyed() && win.isVisible()) };
