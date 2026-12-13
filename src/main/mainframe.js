'use strict';

// Her Mainframe: what opens when you right-click her, as her native sibling has it — a small cyberpunk panel by
// the cursor with her BRAIN, VOICE and CAPRI settings, instead of a plain Windows menu. The full menu is one
// button away ("More…"), and the tray icon keeps it as it was.

const path = require('node:path');
const { BrowserWindow, ipcMain, screen } = require('electron');
const config = require('./config');

const W = 980;
const H = 720;
let win = null;
let hooks = null;
let pinned = false;
let goto = null; // the page asked for by open(page): 'downloads' // on the Chat tab it doesn't go away when you click elsewhere
let closeVersion=0;
let capriOpening=false;
let workspaceRestore=null,expansion=null,commandBounds=null;

function register({ state, act, energyPosition }) {
  hooks = { state, act, energyPosition };
  require('./browser-window').register({mainOwner:()=>win,savePreference:(key,value)=>act('set',{key,value})});
  // VPN removed: browser networking uses its isolated session.
  // a page to show first, when she was opened for one (her downloads): handed over once, with the state
  ipcMain.handle('mf:state', () => { const st = state(); if (goto) { st.goto = goto; goto = null; } return st; });
  ipcMain.handle('mf:act', async (_e, name, arg) => {
    try {
      const extra = await act(name, arg);
      return { ok: true, ...(extra && typeof extra === 'object' ? extra : {}), state: state() };
    } catch (err) {
      return { ok: false, error: err.message || String(err), state: state() };
    }
  });
  ipcMain.handle('mf:prepare-close', async event => {
    if(event.sender!==win?.webContents)throw Error('Недоступно');
    const current=win,ticket=++closeVersion,start=require('./window-transition').point(current.getBounds());
    const target=await hooks?.energyPosition?.().catch(()=>null);
    if(ticket!==closeVersion||current.isDestroyed()||!current.isVisible())return false;
    await new Promise(resolve=>{
      let settled=false;const ready=()=>{if(!settled){settled=true;resolve();}};
      require('./window-transition').travel(start,target,ready).finally(ready);
    });
    return ticket===closeVersion&&!current.isDestroyed()&&current.isVisible();
  });
  ipcMain.handle('mf:expand-workspace',async event=>{
    if(event.sender!==win?.webContents)throw Error('Недоступно');
    if(expansion)return null;
    const current=win,from=current.getBounds(),expanded=!workspaceRestore;
    const target=workspaceRestore || screen.getDisplayMatching(from).bounds;
    if(expanded)workspaceRestore=from;
    // Transparent Windows windows do not reliably support native fullscreen.
    // Apply the full display bounds once; animate only the compositor in the renderer.
    expansion=true;
    try{current.setBounds(target);return {expanded,from,to:current.getBounds()};}
    finally{expansion=null;if(!expanded)workspaceRestore=null;}
  });
  ipcMain.handle('mf:workspace-plan',event=>{
    if(event.sender!==win?.webContents)throw Error('Unauthorized');
    const from=win.getBounds();return {from,to:workspaceRestore||screen.getDisplayMatching(from).bounds,expanded:!workspaceRestore};
  });
  ipcMain.on('mf:close', event => {if(event.sender===win?.webContents&&win.isVisible())win.hide();});
  ipcMain.on('mf:pin', (_e, on) => { pinned = Boolean(on); });
  let widenRequest=0;
  ipcMain.on('mf:widen-commands',async(event,open=true)=>{
    if(!win||win.isDestroyed()||event.sender!==win.webContents)return;
    if(open===Boolean(commandBounds))return;
    const ticket=++widenRequest;
    const current=win,from=current.getBounds(),area=screen.getDisplayMatching(from).workArea;
    if(open){
      if(workspaceRestore||expansion||from.width>=Math.min(1340,area.width))return;
      commandBounds=from;
    }
    const width=open?Math.min(1340,area.width):commandBounds.width;
    const x=open?Math.min(from.x,area.x+area.width-width):commandBounds.x;
    const target=open?{...from,width,x}:commandBounds;
    if(!open)commandBounds=null;
    if(workspaceRestore){workspaceRestore=target;return;}
    const rootScript=`(()=>{
      const body=document.body;
      body.classList.add('workspace-transitioning');
      window.__capriResizeAnimation?.cancel();
      const frame=document.querySelector('.frame');
      const finish=()=>{
        body.classList.remove('workspace-transitioning');
        document.dispatchEvent(new Event('capri:workspace-transition-end'));
      };
      if(!frame||matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}
      const animation=frame.animate([
        {transform:'translate('+(${from.x-target.x})+'px,'+(${from.y-target.y})+'px) scale('+(${from.width/target.width})+','+(${from.height/target.height})+')',transformOrigin:'top left'},
        {transform:'none',transformOrigin:'top left'}
      ],{duration:260,fill:'backwards',easing:'cubic-bezier(.22,.8,.22,1)'});
      animation.pause();
      const play=()=>{clearTimeout(fallback);animation.play();};
      const fallback=setTimeout(play,100);
      window.addEventListener('resize',play,{once:true});
      window.__capriResizeAnimation=animation;
      animation.finished.catch(()=>{}).finally(finish);
    })()`;
    if(config.load().motion!=='reduced')await current.webContents.executeJavaScript(rootScript).catch(()=>{});
    if(ticket===widenRequest&&!current.isDestroyed())current.setBounds(target);

  });
  ipcMain.on('mf:resize', (event, size) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
    const bounds = win.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    const width = Math.max(Math.min(680, area.width), Math.min(Number(size?.width) || bounds.width, area.x + area.width - bounds.x));
    const height = Math.max(Math.min(540, area.height), Math.min(Number(size?.height) || bounds.height, area.y + area.height - bounds.y));
    win.setSize(Math.round(width), Math.round(height));
  });
  ipcMain.on('mf:move', (event, point) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents || workspaceRestore || expansion) return;
    const sx = Number(point?.startX), sy = Number(point?.startY);
    const px = Number(point?.screenX), py = Number(point?.screenY);
    if (![sx, sy, px, py].every(Number.isFinite) || Math.abs(sx)>1e6 || Math.abs(sy)>1e6 || Math.abs(px)>1e6 || Math.abs(py)>1e6) return;
    const bounds = win.getBounds();
    const x = Math.round(sx + px - Number(point.originX));
    const y = Math.round(sy + py - Number(point.originY));
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>1e6 || Math.abs(y)>1e6) return;
    win.setPosition(x, y);
  });
}

// in the middle of the screen the cursor is on
function place() {
  const at = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(at).workArea;
  const { width, height } = sizeIn(area);
  // in the middle of the screen the pointer is on
  const x = Math.round(area.x + (area.width - width) / 2);
  const y = Math.round(area.y + (area.height - height) / 2);
  win.setResizable(true);
  if(!workspaceRestore)win.setBounds({ x, y, width, height });
  win.setResizable(true);
}

const sizeIn = (area) => {
  const saved = config.load().mainframeSize || {};
  return { width: Math.min(Math.max(680, Number(saved.width) || W), area.width - 16), height: Math.min(Math.max(540, Number(saved.height) || H), area.height - 16) };
};

function open(page = null, arrivalFrom = null) {
  ++closeVersion;
  if(page==='browser')return require('./browser-window').open();
  goto = typeof page === 'string' ? page : 'main'; // (a tray click passes its event: not a page)
  page = goto;
  if (win && !win.isDestroyed() && page) win.webContents.send('mf:goto', page);
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      width: W, height: H, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: true, minWidth: 680, minHeight: 540, skipTaskbar: true, alwaysOnTop: false, title: 'Project Capri',
      webPreferences: { preload: path.join(__dirname, '..', 'mainframe-preload.js'), autoplayPolicy: 'no-user-gesture-required', contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setMenu(null);
    let resizeSave;
    win.on('resize', () => { clearTimeout(resizeSave); resizeSave = setTimeout(() => { if (!win || win.isDestroyed() || win.isFullScreen() || commandBounds || workspaceRestore || expansion) return; const [width, height] = win.getSize(); config.save({ mainframeSize: { width, height } }); }, 350); });
    showWhenReady(2500, arrivalFrom); // (v104) listening for its "ready" before it loads: a fast page used to say it before anyone heard
    win.loadURL('capri://app/src/renderer/mainframe.html');
    // like a menu: it goes when you click elsewhere
    // it stays open when you click elsewhere: ✕ or Esc close it
    win.on('closed', () => { win = null; commandBounds=null; workspaceRestore=null; expansion=null; });
    // hidden a while: closed for real (a hidden window still holds its 100+ MB); it opens again in a blink
    let unload = null;
    win.on('hide', () => { clearTimeout(unload); unload = setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.destroy(); }, 3 * 60e3); });
    win.on('show', () => clearTimeout(unload));
    // (v102) shown only once its page is drawn and folded to nothing (mf:ready), then it opens on screen (mf:visible):
    // no flash of the whole window, or of the last time it was open, before its opening animation
    return;
  }
  place();
  win.webContents.send('mf:opened');
  showWhenReady(250, arrivalFrom);
}

let readyWait = null;
function showWhenReady(fallback, arrivalFrom = null) {
  const current=win,ticket=closeVersion;
  clearTimeout(readyWait?.timer);
  if (readyWait) ipcMain.removeListener('mf:ready', readyWait.go);
  const go = () => {
    clearTimeout(readyWait?.timer);
    ipcMain.removeListener('mf:ready', go);
    readyWait = null;
    if (current!==win || current.isDestroyed() || ticket!==closeVersion) return;
    place();
    const show = () => {
      if (current!==win || current.isDestroyed() || ticket!==closeVersion) return;
      capriOpening=false;
      win.show();
      win.focus();
      win.webContents.send('mf:visible');
    };
    if (arrivalFrom) require('./window-transition').arrive(win, arrivalFrom, show);
    else show();
  };
  readyWait = { go, timer: setTimeout(go, fallback) };
  ipcMain.once('mf:ready', go);
}

async function openFromCapri() {
  if(capriOpening){capriOpening=false;++closeVersion;return;}
  if(win && !win.isDestroyed() && win.isVisible()){hide();return;}
  capriOpening=true;
  const ticket=++closeVersion;
  const from = await hooks?.energyPosition?.().catch(() => null);
  if(ticket!==closeVersion)return;
  open(null, from);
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
async function finishClose() {
  if(!win||win.isDestroyed()||!win.isVisible())return;
  const current=win,ticket=++closeVersion,start=require('./window-transition').point(current.getBounds());
  current.hide();
  const target=await hooks?.energyPosition?.().catch(()=>null);
  if(ticket!==closeVersion||current.isDestroyed())return;
  await require('./window-transition').travel(start,target);
}
const hide = () => {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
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

module.exports = { workspaceOwner:()=>win&&!win.isDestroyed()?win:null, register, open, openFromCapri, changed, dl, hide, chat, heard, thought, live, dictated, owner: () => win && !win.isDestroyed() && win.isVisible() ? win : null };
