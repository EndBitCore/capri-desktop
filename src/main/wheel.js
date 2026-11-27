'use strict';

// (v108) The converter's wheel (convert.js): a small see-through window that comes up under the pointer when you drag
// files with Ctrl held, and takes the drop. Only that little window catches it: a Ctrl-drag anywhere else (a copy into
// a folder) goes on as Windows does it.

const path = require('node:path');
const { BrowserWindow, ipcMain, screen } = require('electron');
const convert = require('./convert');
const filee = require('./filee-bridge');
const crop = require('./crop');
const { DEFAULT_THEME, resolveTheme } = require('./themes');

const SIZE = 440; // room for a readable 360 px dial, controls and lightning
let win = null;
let deps = null;
let working = false;
let shownAt = 0;
let ready = false;
let pending = null;

function create() {
  ready = false;
  win = new BrowserWindow({
    width: SIZE, height: SIZE, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, movable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false,
    title: 'Capri // CONVERT',
    webPreferences: { preload: path.join(__dirname, '..', 'wheel-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setMenu(null);
  win.webContents.once('did-finish-load', () => {
    ready = true;
    if (pending) {
      const { bounds, settings } = pending;
      pending = null;
      win.setBounds(bounds);
      win.showInactive();
      win.webContents.send('wheel:open', settings);
    }
    // Developer-only visual check; never enabled by Capri itself or packaged shortcuts.
    if (process.env.CAPRI_WHEEL_PREVIEW === '1') {
      const area = screen.getPrimaryDisplay().workArea;
      win.setBounds({ x: Math.round(area.x + (area.width - SIZE) / 2), y: Math.round(area.y + (area.height - SIZE) / 2), width: SIZE, height: SIZE });
      win.showInactive();
      win.webContents.send('wheel:open', { lang: 'ru', theme: DEFAULT_THEME, motion: 'auto', volume: 0 });
      setTimeout(() => { if (!win?.isDestroyed()) win.webContents.send('wheel:preview'); }, 80);
    }
  });
  win.loadURL('capri://app/src/renderer/wheel.html');
  win.on('closed', () => { win = null; ready = false; pending = null; });
}

/** The drag began (physical pixels): the wheel comes up centred on the pointer. */
function open(pt) {
  if (working || !deps?.enabled()) return;
  if (!win || win.isDestroyed()) create();
  const dip = screen.screenToDipPoint(pt);
  const area = screen.getDisplayNearestPoint(dip).bounds;
  const x = Math.round(Math.min(Math.max(dip.x - SIZE / 2, area.x - SIZE / 2 + 40), area.x + area.width - SIZE / 2 - 40));
  const y = Math.round(Math.min(Math.max(dip.y - SIZE / 2, area.y - SIZE / 2 + 40), area.y + area.height - SIZE / 2 - 40));
  const bounds = { x, y, width: SIZE, height: SIZE };
  const settings = { lang: deps.lang(), theme: resolveTheme(deps.theme?.()), motion: deps.motion(), volume: deps.volume?.() ?? 0.6 };
  shownAt = Date.now();
  if (!ready) { pending = { bounds, settings }; return; }
  win.setBounds(bounds);
  win.showInactive();
  win.webContents.send('wheel:open', settings);
}

/** The mouse button went up (wherever): a wheel that got no drop goes. */
function up() {
  pending = null;
  if (win && !win.isDestroyed() && win.isVisible()) win.webContents.send('wheel:up');
}

function flip() {
  if (!working && win && !win.isDestroyed() && win.isVisible()) win.webContents.send('wheel:flip');
}
function nextPage() {
  if (!working && win && !win.isDestroyed() && win.isVisible()) win.webContents.send('wheel:page');
}

function hide() {
  if (win && !win.isDestroyed()) win.hide();
}

function init(d) {
  deps = d;
  filee.warm(); // one hidden start at app launch; dragging never waits for the format catalogue
  ipcMain.handle('wheel:targets', async (e, { mimes = [], paths = [], folders = false, full = false, requestId = 0 } = {}) => {
    const query = { mimes, paths, folders };
    const base = convert.targetsFor(query);
    const result = { kind: folders || filee.sourceIds(query).includes('folder') ? 'folder' : base.kind,
      targets: base.targets, actions: filee.executable() ? filee.toolsFor(query) : convert.actionsFor(query) };
    if (!filee.executable()) return result;
    if (full) return { ...result, targets: await filee.targetsFor(query) || base.targets };
    filee.targetsFor(query).then((targets) => {
      if (targets && !e.sender.isDestroyed()) e.sender.send('wheel:expanded', { requestId, targets });
    }).catch(() => {});
    return result;
  });
  ipcMain.on('wheel:hide', () => { if (!working) hide(); });
  ipcMain.handle('wheel:run', async (e, { paths = [], to = '', action = '' } = {}) => {
    const files = (Array.isArray(paths) ? paths : []).filter(Boolean).slice(0, 50);
    if (!files.length || (!to && !action)) return { ok: false, error: 'нечего' };
    working = true;
    deps.note?.(`конвертер: ${files.length} файл(ов) → ${action || String(to).toUpperCase()}`);
    try {
      const progress = { onProgress: (p) => { if (!e.sender.isDestroyed()) e.sender.send('wheel:progress', p); } };
      const res = action === 'filee:crop' ? await crop.run(files, progress)
        : action?.startsWith('filee:') ? await filee.run(files, { preset: action.slice(6) }, progress)
        : action ? await convert.runAction(files, action, progress)
          : filee.executable() ? await filee.run(files, { to: String(to).toLowerCase() }, progress)
            : await convert.convertAll(files, String(to).toLowerCase(), progress);
      if (res.outs.length) {
        deps.note?.(`конвертер: готово — ${res.outs.map((o) => path.basename(o)).join(', ')}`);
        // her lightning strikes where the new file comes out (the wheel's middle, where you let go)
        const b = win?.getBounds();
        if (b) deps.bolt?.({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
      }
      if (res.errors.length) deps.note?.(`конвертер: не вышло — ${res.errors.map((x) => `${path.basename(x.file || '?')}: ${x.error}`).join('; ')}`);
      return res;
    } finally {
      working = false;
    }
  });
  create(); // Prepare the page at startup, before the first file drag.
}

module.exports = { init, open, up, flip, nextPage, hide };
