'use strict';
const path = require('node:path');
const { BrowserWindow, ipcMain, screen } = require('electron');
const { resolveTheme } = require('./themes');
const SIZE = 400;
let win = null;
let deps = null;
let ready = false;
let pending = null;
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
    backgroundColor: '#00000000', resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, title: 'Capri // Быстрое меню',
    webPreferences: { preload: path.join(__dirname, '..', 'wheel-preload.js'), contextIsolation: true, sandbox: true } });
  win.setMenu(null);
  win.webContents.once('did-finish-load', () => { ready = true; if (pending) { const point = pending; pending = null; show(point); } });
  win.on('blur', () => setTimeout(() => { if (win && !win.isDestroyed() && !win.isFocused()) hide(); }, 120));
  win.on('closed', () => { win = null; ready = false; });
  win.loadURL('capri://app/src/renderer/wheel.html');
}
function show(point) {
  const area = screen.getDisplayNearestPoint(point).workArea;
  win.setBounds({ x: Math.round(Math.max(area.x, Math.min(point.x - SIZE / 2, area.x + area.width - SIZE))),
    y: Math.round(Math.max(area.y, Math.min(point.y - SIZE / 2, area.y + area.height - SIZE))), width: SIZE, height: SIZE });
  win.show(); win.focus();
  const chipOpen = require('./backpack').visible();
  win.webContents.send('wheel:open', { actions: actions.filter(action => action.id !== 'snip' || deps.snipEnabled?.() !== false).map(action => action.id === 'backpack'
    ? { ...action, label: chipOpen ? 'ЗАКРЫТЬ ЧИП' : 'ОТКРЫТЬ ЧИП' } : action),
    lang: deps.lang(), theme: resolveTheme(deps.theme()), motion: deps.motion() });
}
function open(point = screen.getCursorScreenPoint()) {
  if (!win || win.isDestroyed()) create();
  if (!ready) { pending = point; return; }
  if (win.isVisible()) { hide(); return; }
  show(point);
}
function hide() { pending = null; if (win && !win.isDestroyed()) win.hide(); }
function init(d) {
  deps = d;
  ipcMain.on('wheel:hide', event => { if (event.sender === win?.webContents) hide(); });
  ipcMain.handle('wheel:run', (event, id) => {
    if (event.sender !== win?.webContents || !actions.some(action => action.id === id)) return false;
    hide(); deps.run(id); return true;
  });
}
module.exports = { init, open, hide };
