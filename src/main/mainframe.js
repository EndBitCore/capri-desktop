'use strict';
const geometry=require('./window-geometry');

// Her Mainframe: what opens when you right-click her, as her native sibling has it — a small cyberpunk panel by
// the cursor with her BRAIN, VOICE and CAPRI settings, instead of a plain Windows menu. The full menu is one
// button away ("More…"), and the tray icon keeps it as it was.

const path = require('node:path');
const { BrowserWindow, ipcMain, screen } = require('electron');
const config = require('./config');

const W = 980;
const H = 720;
let win = null;
let pinned = false;
let goto = null; // the page asked for by open(page): 'downloads' // on the Chat tab it doesn't go away when you click elsewhere
let closeVersion=0;
let rendererReady = null;
let closing = false;
let currentPage = 'main';
let workspaceRestore=null,expansion=null,commandBounds=null;

function register({ state, act }) {
  require('./browser-window').register({mainOwner:()=>win,savePreference:(key,value)=>act('set',{key,value})});
  // VPN removed: browser networking uses its isolated session.
  // a page to show first, when she was opened for one (her downloads): handed over once, with the state
  ipcMain.handle('mf:state', () => { const st = state(); if (goto) { st.goto = goto; goto = null; } return st; });
  ipcMain.handle('mf:act', async (_e, name, arg) => {
    try {
      const extra = await act(name, arg);
      if (['appUpdateStatus', 'appUpdateCheck', 'appUpdateInstall'].includes(name)) return { ok: true, update: extra };
      return { ok: true, ...(extra && typeof extra === 'object' ? extra : {}), state: state() };
    } catch (err) {
      return { ok: false, error: err.message || String(err), state: state() };
    }
  });
  ipcMain.handle('mf:expand-workspace',async (event, requested, smooth)=>{
    if(event.sender!==win?.webContents)throw Error('Недоступно');
    if(expansion)return null;
    const current=win,from=current.getBounds(),expanded=!workspaceRestore;
    if (typeof requested === 'boolean' && requested !== expanded) return null;
    const target=workspaceRestore || screen.getDisplayMatching(from).bounds;
    if(expanded)workspaceRestore=from;
    // Transparent Windows windows do not reliably support native fullscreen.
    expansion=true;
    try {
      if(smooth===true) await geometry.resizeWindow(current,from,target,220);
      else current.setBounds(target);
      if(!current.isDestroyed())return geometry.transition(from,current.getBounds(),expanded);
    }
    finally{expansion=null;if(!expanded)workspaceRestore=null;}
  });
  ipcMain.handle('mf:workspace-plan',event=>{
    if(event.sender!==win?.webContents)throw Error('Unauthorized');
    const from=win.getBounds();return geometry.transition(from,workspaceRestore||screen.getDisplayMatching(from).bounds,!workspaceRestore);
  });
  ipcMain.on('mf:page', (event, page) => {
    if (event.sender === win?.webContents && typeof page === 'string') currentPage = page;
  });
  ipcMain.on('mf:close', event => {
    if (win && event.sender === win.webContents && closing && win.isVisible()) win.hide();
  });
  ipcMain.on('mf:closing', event => { if (event.sender === win?.webContents) closing = true; });
  ipcMain.on('mf:pin', (_e, on) => { pinned = Boolean(on); });
  function commandResize(event, open) {
    if (!win || win.isDestroyed() || event.sender !== win.webContents) throw Error('Недоступно');
    if (open === Boolean(commandBounds) || expansion || (open && workspaceRestore)) return null;
    const from = win.getBounds();
    if (!open) return { from, to: commandBounds, expanded: false };
    const area = screen.getDisplayMatching(from).workArea;
    const width = Math.min(1340, area.width);
    if (from.width >= width) return null;
    const x = Math.max(area.x, Math.min(from.x, area.x + area.width - width));
    return { from, to: { ...from, x, width }, expanded: true };
  }
  ipcMain.handle('mf:commands-plan', commandResize);
  ipcMain.handle('mf:widen-commands', (event, open, smooth) => {
    const target = commandResize(event, open);
    if (!target) return null;
    if (workspaceRestore) {
      workspaceRestore = target.to;
      commandBounds = null;
      return null;
    }
    if(smooth===true){
      const current=win;
      expansion=true;
      return geometry.resizeWindow(current,target.from,target.to,210).then(()=>{
        if(current.isDestroyed())return null;
        commandBounds = open ? target.from : null;
        return {...target,to:current.getBounds()};
      }).finally(()=>{expansion=null;});
    }
    win.setBounds(target.to);
    commandBounds = open ? target.from : null;
    return { ...target, to: win.getBounds() };
  });
  ipcMain.on('mf:resize', (event, size) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents || workspaceRestore || expansion) return;
    const bounds = win.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    const width = geometry.extent(Number(size?.width) || bounds.width, Math.min(680, area.width), area.x + area.width - bounds.x);
    const height = geometry.extent(Number(size?.height) || bounds.height, Math.min(540, area.height), area.y + area.height - bounds.y);
    if (Math.round(width) !== bounds.width || Math.round(height) !== bounds.height) {
      win.setSize(Math.round(width), Math.round(height));
    }
  });
  ipcMain.on('mf:move', (event, point) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents || workspaceRestore || expansion) return;
    const sx = Number(point?.startX), sy = Number(point?.startY);
    const px = Number(point?.screenX), py = Number(point?.screenY);
    if (![sx, sy, px, py].every(Number.isFinite) || Math.abs(sx)>1e6 || Math.abs(sy)>1e6 || Math.abs(px)>1e6 || Math.abs(py)>1e6) return;
    const x = Math.round(sx + px - Number(point.originX));
    const y = Math.round(sy + py - Number(point.originY));
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>1e6 || Math.abs(y)>1e6) return;
    win.setPosition(x, y);
  });
}

// in the middle of the screen the cursor is on
function initialBounds() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const { width, height } = sizeIn(area);
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width, height,
  };
}

const sizeIn = (area) => {
  const saved = config.load().mainframeSize || {};
  return { width: Math.min(Math.max(680, Number(saved.width) || W), area.width - 16), height: Math.min(Math.max(540, Number(saved.height) || H), area.height - 16) };
};

function open(page = null) {
  ++closeVersion;
  if(page==='browser')return require('./browser-window').open();
  goto = typeof page === 'string' ? page : 'main'; // (a tray click passes its event: not a page)
  page = goto;
  currentPage = page;
  if (win && !win.isDestroyed() && page) win.webContents.send('mf:goto', page);
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      ...initialBounds(), show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: true, minWidth: 680, minHeight: 540, skipTaskbar: true, alwaysOnTop: false, title: 'Project Capri',
      webPreferences: { preload: path.join(__dirname, '..', 'mainframe-preload.js'), autoplayPolicy: 'no-user-gesture-required', contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setMenu(null);
    win.on('will-move', event => { if (workspaceRestore) event.preventDefault(); });
    win.on('will-resize', event => { if (workspaceRestore) event.preventDefault(); });
    let resizeSave;
    win.on('resize', () => { clearTimeout(resizeSave); resizeSave = setTimeout(() => { if (!win || win.isDestroyed() || win.isFullScreen() || commandBounds || workspaceRestore || expansion) return; const [width, height] = win.getSize(); config.save({ mainframeSize: { width, height } }); }, 350); });
    const loading = win;
    const markReady = event => {
      if (event.sender !== loading.webContents) return;
      ipcMain.removeListener('mf:ready', markReady);
      if (loading === win) {
        rendererReady = loading;
        // The fallback may have shown the window before the renderer was ready.
        if (loading.isVisible()) loading.webContents.send('mf:visible', currentPage);
      }
    };
    ipcMain.on('mf:ready', markReady);
    showWhenReady(1500);
    win.loadURL('capri://app/src/renderer/mainframe.html');
    // like a menu: it goes when you click elsewhere
    // it stays open when you click elsewhere: ✕ or Esc close it
    win.on('closed', () => { ipcMain.removeListener('mf:ready', markReady); rendererReady = null; win = null; commandBounds=null; workspaceRestore=null; expansion=null; });
    // hidden a while: closed for real (a hidden window still holds its 100+ MB); it opens again in a blink
    let unload = null;
    win.on('hide', () => { clearTimeout(unload); unload = setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.destroy(); }, 3 * 60e3); });
    win.on('show', () => clearTimeout(unload));
    // (v102) shown only once its page is drawn and folded to nothing (mf:ready), then it opens on screen (mf:visible):
    // no flash of the whole window, or of the last time it was open, before its opening animation
    return;
  }
  if (win.isVisible() && !win.isMinimized() && !closing) { win.focus(); return; }
  if (rendererReady !== win) { showWhenReady(1500); return; }
  closing = false;
  win.webContents.send('mf:opened');
  win.show();
  win.focus();
  win.webContents.send('mf:visible', currentPage);
}

let readyWait = null;
function showWhenReady(fallback) {
  const current=win,ticket=closeVersion;
  clearTimeout(readyWait?.timer);
  if (readyWait) ipcMain.removeListener('mf:ready', readyWait.go);
  const go = event => {
    if (event && (current.isDestroyed() || event.sender !== current.webContents)) return;
    clearTimeout(readyWait?.timer);
    ipcMain.removeListener('mf:ready', go);
    readyWait = null;
    if (current!==win || current.isDestroyed() || ticket!==closeVersion) return;
    closing = false;
    current.show();
    current.focus();
    current.webContents.send('mf:visible', currentPage);
  };
  readyWait = { go, timer: setTimeout(go, fallback) };
  ipcMain.on('mf:ready', go);
}

function toggleStorage() {
  if (win && !win.isDestroyed() && currentPage === 'vault') {
    if (readyWait) {
      ++closeVersion;
      clearTimeout(readyWait.timer);
      ipcMain.removeListener('mf:ready', readyWait.go);
      readyWait = null;
      if (!win.isVisible()) return;
    }
    if (win.isVisible() && !win.isMinimized()) { hide(); return; }
  }
  open('vault');
}

function openFromCapri() {
  if (readyWait) {
    ++closeVersion;
    clearTimeout(readyWait.timer);
    ipcMain.removeListener('mf:ready', readyWait.go);
    readyWait = null;
    if (!win?.isVisible()) return;
  }
  if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && !closing) {
    hide();
    return;
  }
  open(currentPage);
}

/** A download's progress (any of them: { live } or { pull }), for her Settings' bar alone: no whole-page redraw. */
function dl(p) {
  if (win && !win.isDestroyed() && win.isVisible()) win.webContents.send('mf:dl', p);
}

/** Her settings changed elsewhere: the panel shows them. */
function changed() {
  require('./browser-window').changed();
  require('./mini-player').changed();
  require('./dlwin').changed?.();
  require('./textfix').changed?.();
  if (win && !win.isDestroyed() && win.isVisible()) win.webContents.send('mf:changed');
}

// (v102) closed from elsewhere (her menu, a chat starting, quitting): it folds away with its animation first, as with ✕
const hide = () => {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  closing = true;
  win.webContents.send('mf:shut');
  const w = win, version=closeVersion;
  setTimeout(() => { if (w===win && version===closeVersion && !w.isDestroyed() && w.isVisible()) w.hide(); }, 2500);
};

/** The Chat tab: the conversation changed, or her answer is coming in. */
function chat(data) {
  const player=require('./mini-player').islandOwner();
  if(player?.isVisible() && (data.live || data.history))player.webContents.send('mini-player:chat',{live:data.live,history:data.history?.slice(-4)});
  if (win && !win.isDestroyed()) win.webContents.send('mf:chat', data);
}

/** The Hearing tab: a line she just heard from the PC. */
function heard(line) {
  if (win && !win.isDestroyed()) win.webContents.send('mf:heard', line);
}

/** The Log tab: a line of what she thinks or does. */
function thought(entry) {
  if (win && !win.isDestroyed()) win.webContents.send('mf:thought', entry);
}

/** The Log tab: her thinking right now (null: she isn't). */
function live(now) {
  if (win && !win.isDestroyed()) win.webContents.send('mf:live', now);
}

/** (v96) the Chat tab's dictation: a phrase heard ({ text }) or it turned on/off ({ on }). */
function dictated(data) {
  if (win && !win.isDestroyed()) win.webContents.send('mf:dictated', data);
}

module.exports = { workspaceOwner:()=>win&&!win.isDestroyed()?win:null, register, open, openFromCapri, toggleStorage, changed, dl, hide, chat, heard, thought, live, dictated, owner: () => win && !win.isDestroyed() && win.isVisible() ? win : null };
