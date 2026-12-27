'use strict';
const { uiLanguage } = require('./ui-language');
const { app, BrowserWindow, ipcMain, clipboard, ClipboardItem, nativeImage, shell, dialog, screen } = require('electron');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { Worker } = require('node:worker_threads');
const fs = require('node:fs');
const os = require('node:os');
const config = require('./config');
const windowsFileDrag = require('./windows-file-drag');
let keyState = require('./win-key-state');
const RELEASE_GRACE_MS = 5000;
let releaseGraceMs = RELEASE_GRACE_MS;
const pendingReleases = new Map();
const releasingPaths = new Set();
let dragTestHooks = {};
const root = () => config.load().backpackRoot || path.join(require('./sibling').root(), 'Capri-chip');
const legacyRoot = () => path.join(require('./sibling').root(), 'memory', 'backpack');
const store = require('./backpack-store').createBackpackStore(root, legacyRoot, {
  isIgnoredPath: filePath => releasingPaths.has(path.resolve(filePath).toLowerCase()),
});
const windowURL = 'capri://app/src/renderer/new_datachip.html';
const ownURL = /^capri:\/\/app\/src\/renderer\/(?:index|mainframe|new_datachip)\.html(?:[?#]|$)/;
const windows = new Set();
const closingWindows = new WeakMap();
let quitting = false;
app.on('before-quit', () => { quitting = true; });
let nativeDragActive = false;
let pendingDrag = null;
let dragTimeout = null;
let dragPollTimer = null;
let sendReaction = () => {};
let sendToChat = () => {};

let cachedState = null;
let transferActive = false;
let deleteActive = false;
let cacheRoot = null;
const previewCache = new Map();
const dragIconCache = new Map();
let fallbackDragIcon = null;
const watchers = new Map();
let watchDebounce = null;
let previousCpuSample = null;

function systemUsage() {
  const cpus = os.cpus();
  const currentCpuSample = cpus.map(cpu => cpu.times);
  let cpuPercent = null;
  if (previousCpuSample && previousCpuSample.length === currentCpuSample.length) {
    let idle = 0;
    let total = 0;
    for (let i = 0; i < currentCpuSample.length; i++) {
      const before = previousCpuSample[i];
      const after = currentCpuSample[i];
      const deltaIdle = Math.max(0, after.idle - before.idle);
      const deltaTotal = Object.keys(after).reduce((sum, key) => sum + Math.max(0, after[key] - before[key]), 0);
      idle += deltaIdle;
      total += deltaTotal;
    }
    if (total > 0) cpuPercent = Math.round(Math.max(0, Math.min(100, (1 - idle / total) * 100)) * 10) / 10;
  }
  previousCpuSample = currentCpuSample;
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();
  return {
    cpuPercent,
    memoryTotal: totalMemory,
    memoryUsed: Math.max(0, totalMemory - freeMemory),
    uptime: os.uptime(),
  };
}

function setBounded(map, key, value, max) {
  if (map.has(key)) map.delete(key);
  else if (map.size >= max) map.delete(map.keys().next().value);
  map.set(key, value);
}

function loadFresh() {
  if(transferActive && cachedState)return cachedState;
  const currentRoot = root();
  const state = store.load();
  cachedState = state;
  cacheRoot = currentRoot;
  return state;
}

function getCachedState() {
  const currentRoot = root();
  if (cachedState && cacheRoot === currentRoot) return cachedState;
  return loadFresh();
}

function invalidateCache() {
  if(transferActive)return;
  cachedState = null;
}

// Copies between disks can take seconds; keep the window and its animations responsive.
// Only this worker may modify the inventory while its disk transaction is running.
async function transferOnDisk(operation,...args) {
  if(transferActive || deleteActive)throw Error('Дождитесь текущей операции с файлами.');
  loadFresh();
  transferActive=true;
  try {
    return await new Promise((resolve,reject)=>{
      const workerFile=path.join(__dirname,'backpack-transfer-worker.js').replace(`app.asar${path.sep}`,`app.asar.unpacked${path.sep}`);
      const worker=new Worker(workerFile,{
        workerData:{operation,args,root:root(),legacyRoot:legacyRoot(),ignored:[...releasingPaths]},
      });
      worker.once('message',reply=>reply.ok?resolve(reply.result):reject(Error(reply.error)));
      worker.once('error',reject);
      worker.once('exit',code=>reject(Error(`Перенос прерван (${code}).`)));
    });
  } finally {
    transferActive=false;
    invalidateCache();
  }
}

function resizePreserveAspect(image, maxEdge = 64) {
  const { width, height } = image.getSize();
  if (!width || !height || (width <= maxEdge && height <= maxEdge)) return image;
  return image.resize(width >= height ? { width: maxEdge, quality: 'good' } : { height: maxEdge, quality: 'good' });
}

function avifThumbnail(file) {
  return new Promise(resolve => {
    execFile(require('./inspect').ffmpegPath(), [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '2', '-i', file,
      '-frames:v', '1', '-vf', 'scale=320:320:force_original_aspect_ratio=decrease',
      '-c:v', 'png', '-threads', '1', '-f', 'image2pipe', 'pipe:1',
    ], { encoding: 'buffer', maxBuffer: 1024 * 1024, timeout: 15000, windowsHide: true },
    (error, data) => resolve(error ? nativeImage.createEmpty() : nativeImage.createFromBuffer(data)));
  });
}

function getFallbackDragIcon() {
  if (fallbackDragIcon && !fallbackDragIcon.isEmpty()) return fallbackDragIcon;
  for (const rel of ['../../assets/icons/capri.png', '../../assets/icons/tray.png']) {
    const candidate = path.join(__dirname, rel);
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) {
        fallbackDragIcon = resizePreserveAspect(img, 48);
        return fallbackDragIcon;
      }
    }
  }
  fallbackDragIcon = nativeImage.createFromBitmap(Buffer.from([245, 22, 87, 255]), { width: 1, height: 1 });
  return fallbackDragIcon;
}

function closeWatchers() {
  clearTimeout(watchDebounce);
  watchDebounce = null;
  for (const watcher of watchers.values()) {
    try { watcher.close(); } catch {}
  }
  watchers.clear();
}

function scheduleWatchRefresh() {
  if (nativeDragActive || transferActive) return;
  clearTimeout(watchDebounce);
  watchDebounce = setTimeout(() => {
    watchDebounce = null;
    if (nativeDragActive || transferActive) return;
    invalidateCache();
    changed();
    syncWatchers();
  }, 180);
  if (typeof watchDebounce.unref === 'function') watchDebounce.unref();
}

function syncWatchers() {
  const workspace = require('./mainframe').workspaceOwner();
  const hasVisibleWindow = workspace?.isVisible() || require('./widget-windows').hasVisibleFolder() || [...windows].some(win => !win.isDestroyed() && win.isVisible());
  if (!hasVisibleWindow) {
    closeWatchers();
    return;
  }
  const currentRoot = root();
  let tabs = [];
  try { tabs = getCachedState().tabs || []; } catch { return; }
  const targets = new Set([currentRoot]);
  for (const tab of tabs) {
    if (tab.id === 'main') continue;
    try { targets.add(store.directoryFor(tab)); } catch { /* Linked folder offline. */ }
  }
  for (const [dir, watcher] of watchers.entries()) {
    if (!targets.has(dir)) {
      try { watcher.close(); } catch {}
      watchers.delete(dir);
    }
  }
  for (const dir of targets) {
    if (watchers.has(dir) || !fs.existsSync(dir)) continue;
    try {
      const watcher = fs.watch(dir, () => scheduleWatchRefresh());
      watcher.on('error', () => {
        try { watcher.close(); } catch {}
        watchers.delete(dir);
      });
      watchers.set(dir, watcher);
    } catch {}
  }
}

const DEFAULT_WIDTH = 1040;
const DEFAULT_HEIGHT = 660;
const MIN_WIDTH = 394;
const MIN_HEIGHT = 350;
const MAX_WIDTH = 1600;
const MAX_HEIGHT = 1000;
function raisePinned() {
  if (quitting || nativeDragActive) return;
  for (const win of windows) {
    if (!win.isDestroyed() && win.isVisible() && !win.isMinimized() && win.isAlwaysOnTop()) win.moveTop();
  }
}

function showWindow(win) {
  clearTimeout(closingWindows.get(win));
  closingWindows.delete(win);
  if (win.isMinimized()) win.restore();
  win.show();
  win.webContents.send('backpack:visibility', true, config.load().motion);
}

function hideWindow(win, minimize = false) {
  if (win.isDestroyed() || !win.isVisible() || closingWindows.has(win)) return;
  if (minimize) return win.minimize();
  const motion = config.load().motion;
  win.webContents.send('backpack:visibility', false, motion);
  const timer = setTimeout(() => {
    closingWindows.delete(win);
    if (!win.isDestroyed()) win.hide();
  }, motion === 'reduced' ? 0 : 335);
  closingWindows.set(win, timer);
}

function open(tabId) {
  const tabs = getCachedState().tabs;
  if (!tabId) {
    tabId = tabs.find(tab => tab.id === config.load().backpackLastTab)?.id || tabs[0]?.id;
    if (!tabId) return;
  }
  if (!tabs.some(tab => tab.id === tabId)) return;
  config.save({ backpackLastTab: tabId });
  const savedWidget = config.load().backpackWidgets?.[tabId];
  const pointer = screen.getCursorScreenPoint();
  const area = savedWidget && Number.isFinite(savedWidget.x) && Number.isFinite(savedWidget.y)
    ? screen.getDisplayNearestPoint({ x: savedWidget.x, y: savedWidget.y }).workArea : screen.getDisplayNearestPoint(pointer).workArea;
  const position = (width, height, offset = 0) => {
    const gap = 18;
    const beside = pointer.x + gap + width <= area.x + area.width
      ? pointer.x + gap : pointer.x - width - gap;
    return {
      x: Math.round(Math.max(area.x, Math.min(area.x + area.width - width, savedWidget?.x ?? beside + offset))),
      y: Math.round(Math.max(area.y, Math.min(area.y + area.height - height, savedWidget?.y ?? pointer.y - height / 2 + offset))),
    };
  };
  const existing = [...windows].reverse().find(win => !win.isDestroyed());
  if (existing) {
    showWindow(existing);
    existing.focus();
    syncWatchers();
    return;
  }
  const maxW = Math.min(MAX_WIDTH, area.width);
  const maxH = Math.min(MAX_HEIGHT, area.height);
  const minW = Math.min(MIN_WIDTH, maxW);
  const minH = Math.min(MIN_HEIGHT, maxH);
  const saved = savedWidget || config.load().backpackSize || {};
  const width = Math.min(Math.max(minW, Number(saved.width) || DEFAULT_WIDTH), maxW);
  const height = Math.min(Math.max(minH, Number(saved.height) || DEFAULT_HEIGHT), maxH);
  const offset = Math.min(windows.size, 5) * 22;
  const pinned = config.load().backpackPinnedTabs?.[tabId] !== false;
  const win = new BrowserWindow({
    width, height, minWidth: minW, minHeight: minH, maxWidth: maxW, maxHeight: maxH,
    ...position(width, height, offset),
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    resizable: true, maximizable: false, alwaysOnTop: pinned, show: false,
    webPreferences: { preload: path.join(__dirname, '../backpack-preload.js'), contextIsolation: true, sandbox: true },
  });
  win.setMenu(null);
  if (pinned) win.setAlwaysOnTop(true, 'screen-saver');
  windows.add(win);
  win.chipTab = tabId;
  let resizeTimer = null;
  const persist = () => {
    if (win.isDestroyed()) return;
    const widgets = { ...(config.load().backpackWidgets || {}) };
    widgets[win.chipTab] = win.chipVideoBounds?.bounds || win.getBounds();
    config.save({ backpackWidgets: widgets });
  };
  const saveLater = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(persist, 250);
  };
  win.on('resize', saveLater);
  win.on('move', saveLater);
  win.on('moved', saveLater);
  win.on('close', persist);
  win.on('close', event => { if (!quitting) { event.preventDefault(); hideWindow(win); } });
  win.webContents.setWindowOpenHandler(({url}) => { if(/^https?:\/\//i.test(url))require('./browser-routing').open(url).catch(()=>{});return { action: 'deny' }; });
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.once('ready-to-show', () => {
    persist();
    showWindow(win);
    syncWatchers();
  });
  win.on('show', syncWatchers);
  win.on('hide', syncWatchers);
  win.on('focus', () => {
    windows.delete(win);
    windows.add(win);
    config.save({ backpackLastTab: win.chipTab });
  });
  win.on('closed', () => {
    clearTimeout(closingWindows.get(win));
    clearTimeout(resizeTimer);
    windows.delete(win);
    syncWatchers();
  });
  win.loadURL(`${windowURL}?tab=${encodeURIComponent(tabId)}&lang=${uiLanguage()}`).catch(error => {
    console.error('[capri] chip window:', error);
    if (!win.isDestroyed()) win.destroy();
  });
}

function toggle() {
  if (visible()) for (const win of windows) hideWindow(win);
  else open();
}

function visible() {
  return [...windows].some(win => !win.isDestroyed() && win.isVisible() && !win.isMinimized() && !closingWindows.has(win));
}

function ownsDrag() {
  return nativeDragActive || windows.has(BrowserWindow.getFocusedWindow());
}

async function setRoot(destination) {
  if (nativeDragActive || transferActive || deleteActive) throw Error('Сначала завершите операцию с файлами.');
  if (path.resolve(root()).toLowerCase() === path.resolve(destination).toLowerCase()) return root();
  closeWatchers();
  flushPendingReleases();
  try {
    await transferOnDisk('relocate',destination);
    config.save({ backpackRoot: destination });
    invalidateCache();
    changed();
  } finally {
    syncWatchers();
  }
  return root();
}

function finalizeRelease(undoId, attempt = 0) {
  const release = pendingReleases.get(undoId);
  if (!release) return;
  const remaining = [];
  for (const entry of release.entries) {
    if (!fs.existsSync(entry.file)) {
      releasingPaths.delete(entry.key);
      continue;
    }
    try {
      fs.rmSync(entry.file, { recursive: true, force: true });
      releasingPaths.delete(entry.key);
    } catch (error) {
      if (['EBUSY', 'EPERM', 'EACCES'].includes(error.code) && attempt < 30) {
        remaining.push(entry);
      } else {
        releasingPaths.delete(entry.key);
      }
    }
  }
  if (remaining.length) {
    release.entries = remaining;
    release.timer = setTimeout(() => finalizeRelease(undoId, attempt + 1), 2000);
    if (typeof release.timer.unref === 'function') release.timer.unref();
    return;
  }
  pendingReleases.delete(undoId);
}

function scheduleRelease(items, files) {
  const stateItems = getCachedState().items;
  const undoId = randomUUID();
  const entries = [];
  for (const [index, item] of items.entries()) {
    const file = files[index];
    const key = path.resolve(file).toLowerCase();
    const prevIndex = stateItems.findIndex(entry => entry.id === item.id);
    releasingPaths.add(key);
    entries.push({ item: { ...item, _prevIndex: prevIndex >= 0 ? prevIndex : 0 }, file, key });
    store.forget(item.id);
  }
  const timer = setTimeout(() => finalizeRelease(undoId, 0), releaseGraceMs);
  if (typeof timer.unref === 'function') timer.unref();
  pendingReleases.set(undoId, { entries, timer });
  return undoId;
}

function undoRelease(undoId) {
  const targetId = undoId || [...pendingReleases.keys()].pop();
  const release = targetId ? pendingReleases.get(targetId) : null;
  if (!release) return { ok: false, error: 'Нечего отменять.' };
  clearTimeout(release.timer);
  pendingReleases.delete(targetId);
  for (const entry of release.entries) releasingPaths.delete(entry.key);
  let restored = 0;
  const sorted = [...release.entries].sort((a, b) => (a.item._prevIndex || 0) - (b.item._prevIndex || 0));
  for (const entry of sorted) {
    if (store.restore(entry.item)) restored += 1;
  }
  invalidateCache();
  changed();
  if (!restored) return { ok: false, error: 'Файл уже перемещён с диска.' };
  return { ok: true, count: restored };
}

function flushPendingReleases() {
  for (const [undoId, release] of [...pendingReleases.entries()]) {
    clearTimeout(release.timer);
    for (const entry of release.entries) {
      try { fs.rmSync(entry.file, { recursive: true, force: true }); } catch {}
      releasingPaths.delete(entry.key);
    }
    pendingReleases.delete(undoId);
  }
}

let busy = false, last = '';
function changed() {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && (ownURL.test(window.webContents.getURL()) || window===require('./mainframe').workspaceOwner())) window.webContents.send('backpack:changed');
  }
}

async function capture(automatic = false, tabId, move = false) {
  if (busy || transferActive || deleteActive) { if (automatic) return; throw Error('Запись уже идёт, повторите через секунду.'); }
  busy = true;
  try {
    const text = await clipboard.readText().catch(()=> '');
    let fileClip=null,fileError,png=null;
    // Explorer's cut/copy information is independent of text and image formats.
    if(!text.trim() || !automatic && move && /^https?:\/\/\S+$/i.test(text.trim())){
      try {fileClip=await require('./file-clipboard').read();}catch(error){fileError=error;}
    }
    if (!fileClip?.files?.length && !text.trim()) {
      for (const entry of await clipboard.read().catch(()=>[])) {
        if (entry.types.includes('image/png')) {
          png = Buffer.from(await (await entry.getType('image/png')).arrayBuffer());
          break;
        }
      }
    }
    if(fileError&&!text.trim()&&!png&&!automatic)throw fileError;
    const input = fileClip?.files?.length ? { files: fileClip.files } : png ? { png } : { text };
    const signature = createHash('sha256').update(input.png || JSON.stringify(input)).digest('hex');
    if (automatic && signature === last) return;
    if (automatic && !text.trim() && !png && !fileClip?.files?.length) { last = signature; return; }
    if(nativeDragActive || transferActive || deleteActive)throw Error('Сначала завершите операцию с файлами.');
    if (!automatic && move && fileClip?.move && input.files) {
      const current = loadFresh();
      const managed = [];
      const external = [];
      for (const file of input.files) {
        const item = current.items.find(entry => path.relative(store.file(entry), file) === '');
        if (item) managed.push(item);
        else external.push(file);
      }
      if (external.length) await transferOnDisk('add',{files:external, tabId, move:true});
      const destination = tabId || 'main';
      if(managed.length)await transferOnDisk('moveManyToTab',managed.map(item=>item.id),destination);
    } else {
      if(input.files)await transferOnDisk('add',{...input,tabId});
      else store.add({ ...input, tabId });
    }
    invalidateCache();
    last = signature;
    changed();
    if (!automatic) sendReaction('put');
    return true;
  } finally { busy = false; }
}

function resolveSelection(state, input, fallbackItem) {
  const ids = new Set(Array.isArray(input?.ids) ? input.ids.slice(0, 100) : []);
  if (fallbackItem && !ids.size) ids.add(fallbackItem.id);
  const selected = ids.size ? state.items.filter(entry => ids.has(entry.id)) : [];
  if (selected.length) return selected;
  return fallbackItem ? [fallbackItem] : [];
}

function register({ react, chat, updateConfig } = {}) {
  windowsFileDrag.start();
  if (react) sendReaction = react;
  if (chat) sendToChat = chat;
  const guard = event => {
    const url = event.senderFrame?.url || event.sender.getURL();
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (owner!==require('./mainframe').workspaceOwner() && !ownURL.test(url)) throw Error('Откройте настройки Капри.');
  };
  const desktopNotes = require('./desktop-notes').desktopNotes();
  ipcMain.handle('backpack:notes', async (event, command, input) => {
    try { guard(event); return await desktopNotes.run(command, input || {}); }
    catch (error) { return { ok: false, error: error.message || String(error) }; }
  });
  ipcMain.handle('backpack:timer', (event, command, input) => {
    guard(event);
    const save = patch => typeof updateConfig === 'function' ? updateConfig(patch) : config.save(patch);
    const reminders = config.load().reminders || [];
    if (command === 'list') return reminders.filter(r => r?.source === 'desktop' && r.timer === true);
    if (command === 'add') {
      const at = Number(input?.at), text = typeof input?.text === 'string' ? input.text.trim() : '';
      if (!Number.isFinite(at) || at <= Date.now() || at > Date.now() + 7 * 86400000) throw Error('Timer must be within the next 7 days.');
      if (!text || text.length > 200) throw Error('Timer label must be 1–200 characters.');
      const timer = { id: randomUUID(), at, text, timer: true, made: Date.now(), source: 'desktop' };
      save({ reminders: [...reminders, timer] });
      return timer;
    }
    if (command === 'remove') {
      const id = typeof input === 'string' ? input : input?.id;
      save({ reminders: reminders.filter(r => !(r?.id === id && r?.source === 'desktop' && r.timer === true)) });
      return { ok: true };
    }
    throw Error('Unknown timer command.');
  });
  ipcMain.handle('backpack:add', async (event, input) => {
    guard(event);
    try {
      if(nativeDragActive && pendingDrag && event.sender!==pendingDrag.sender && Array.isArray(input?.files) && input.files.length &&
         input.files.every(file=>typeof file==='string' && pendingDrag.files.some(source=>path.relative(source,file)===''))){
        // A drop into another Capri window is delivered before the native drag ends.
        // Wait for that handoff, then move the managed files through the same inventory.
        const drag=pendingDrag;
        drag.internalTarget=true;
        await new Promise(resolve=>drag.waiters.push(resolve));
        if(drag.copy)input={...input,move:false};
      }
      if (nativeDragActive || transferActive || deleteActive) throw Error('Сначала завершите операцию с файлами.');
      if (input?.foldersAsTabs && Array.isArray(input.files) && input.files.length) {
        if (input.files.length > 100) throw Error('За раз можно перенести до 100 файлов и папок.');
        const sources = [...new Set(input.files.map(file => {
          if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Нужен полный путь к файлу.');
          return path.resolve(file);
        }))].map(file => ({file, directory:fs.lstatSync(file).isDirectory()}));
        const roots = sources.filter(entry => !sources.some(parent => {
          if (!parent.directory || parent === entry) return false;
          const relative = path.relative(parent.file, entry.file);
          return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
        }));
        const tabs = [];
        const files = roots.filter(entry => !entry.directory).map(entry => entry.file);
        const items = files.length ? await transferOnDisk('add',{files, tabId:input.tabId, move:true}) : [];
        for (const {file, directory} of roots) {
          if (directory) {
            const existing = loadFresh().tabs.find(group =>
              (group.folder || group.linkedPath) && path.relative(group.linkedPath || path.join(root(), group.folder), file) === '');
            tabs.push(existing || await transferOnDisk('importFolder',file));
          }
        }
        invalidateCache();
        syncWatchers();
        changed();
        sendReaction('put');
        return {ok:true, items, tabs};
      }
      const items = [];
      const existingTabs = [];
      let files = input?.files;
      if (input?.move === true && Array.isArray(files)) {
        const state = loadFresh();
        const external = [], managed=[];
        const destination = state.tabs.find(group=>group.id===input.tabId)?.id || 'main';
        for (const source of [...new Set(files)]) {
          if (typeof source !== 'string' || !path.isAbsolute(source)) throw Error('Нужен полный путь к файлу.');
          const item = state.items.find(entry=>path.relative(store.file(entry),source)==='');
          const group = state.tabs.find(entry =>
            (entry.folder || entry.linkedPath) && path.relative(entry.linkedPath || path.join(root(), entry.folder), source) === '');
          if (item) managed.push(item.id);
          else if (group) existingTabs.push(group);
          else if (destination==='main' && fs.lstatSync(source).isDirectory()) {
            existingTabs.push(await transferOnDisk('importFolder',source));
          } else external.push(source);
        }
        if(managed.length)items.push(...await transferOnDisk('moveManyToTab',managed,destination));
        files = external;
      }
      const addInput={text:input?.text,files,tabId:input?.tabId,move:input?.move===true};
      if(files?.length)items.push(...await transferOnDisk('add',addInput));
      else if(!input?.files?.length)items.push(...store.add(addInput));

      invalidateCache();
      changed();
      if (items.length || existingTabs.length) sendReaction('put');
      if (existingTabs.length) syncWatchers();
      return { ok: true, items, tabs:existingTabs };
    } catch (error) {
      invalidateCache();
      if (input?.foldersAsTabs) syncWatchers();
      changed();
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('backpack:state', event => {
    guard(event);
    const state = loadFresh();
    syncWatchers();
    return {
      ...state,
      root: root(),
      motion: config.load().motion || 'auto',
    };
  });
  ipcMain.handle('backpack:diskUsage', async event => {
    guard(event);
    const directory = root();
    await fs.promises.mkdir(directory, { recursive: true });
    const stats = await fs.promises.statfs(directory);
    const total = stats.bsize * stats.blocks;
    const free = stats.bsize * stats.bavail;
    return { total, free, used: total - free };
  });
  ipcMain.handle('backpack:systemUsage', event => {
    guard(event);
    return systemUsage();
  });
  ipcMain.handle('backpack:openWindow',event=>{guard(event);return require('./mainframe').open('vault');});
  ipcMain.handle('backpack:toggle',event=>{guard(event);return require('./mainframe').open('vault');});
  ipcMain.handle('backpack:pickFiles', async (event, folders) => {
    guard(event);
    const properties = folders === true ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'];
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties });
    return result.filePaths;
  });
  ipcMain.on('backpack:resize', (event, size) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || !windows.has(win) || win.chipVideoBounds) return;
    const bounds = win.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    const maxW = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, area.x + area.width - bounds.x));
    const maxH = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, area.y + area.height - bounds.y));
    const width = Math.round(Math.max(MIN_WIDTH, Math.min(maxW, Number(size?.width) || bounds.width)));
    const height = Math.round(Math.max(MIN_HEIGHT, Math.min(maxH, Number(size?.height) || bounds.height)));
    win.setBounds({ x: bounds.x, y: bounds.y, width, height });
  });
  ipcMain.on('backpack:window', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!windows.has(win)) return;
    if (action === 'close') win.close();
    if (action === 'minimize') hideWindow(win, true);
    if (action === 'maximize') {
      if (win.chipRestoreBounds) { win.setBounds(win.chipRestoreBounds); win.chipRestoreBounds = null; }
      else {
        win.chipRestoreBounds = win.getBounds();
        const area = screen.getDisplayMatching(win.getBounds()).workArea;
        win.setBounds({ x: area.x, y: area.y, width: Math.min(MAX_WIDTH, area.width), height: Math.min(MAX_HEIGHT, area.height) });
      }
    }
  });
  ipcMain.handle('backpack:windowControl', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if ((!windows.has(win) && win!==require('./mainframe').owner()) || win.isDestroyed()) return { ok: false };
    if (action === 'video-expand' || action === 'video-restore') {
      if (!windows.has(win)) return { ok: false };
      if (action === 'video-expand' && !win.chipVideoBounds) {
        const bounds = win.getBounds();
        const area = screen.getDisplayMatching(bounds).bounds;
        const maximum = win.getMaximumSize();
        win.chipVideoBounds = { bounds, maximum, movable: win.isMovable() };
        win.setMaximumSize(Math.max(maximum[0], area.width), Math.max(maximum[1], area.height));
        win.setBounds(area);
        win.setMovable(false);
      } else if (action === 'video-restore' && win.chipVideoBounds) {
        const { bounds, maximum, movable } = win.chipVideoBounds;
        win.setMovable(movable);
        win.setBounds(bounds);
        win.setMaximumSize(...maximum);
        win.chipVideoBounds = null;
      }
      return { ok: true };
    }
    if (action === 'pin-top') {
      const pinned = !win.isAlwaysOnTop();
      win.setAlwaysOnTop(pinned, 'screen-saver');
      const preferences = config.load().backpackPinnedTabs || {};
      config.save({ backpackPinnedTabs: { ...preferences, [win.chipTab]: pinned } });
    } else if (action !== 'pin-state') return { ok: false };
    return { ok: true, pinned: win.isAlwaysOnTop() };
  });
  ipcMain.handle('backpack:mediaPreview', async (event, id) => {
    guard(event);
    let item = getCachedState().items.find(entry => entry.id === id);
    if (!item) item = loadFresh().items.find(entry => entry.id === id);
    if (!item || !['media', 'file'].includes(item.kind)) return '';
    const file = store.file(item);
    const isVideo = /\.(mp4|webm|mov|mkv|avi|wmv|flv|m4v)$/i.test(file);
    const stat = await fs.promises.stat(file).catch(() => null);
    const cacheKey = `${file}|${stat?.mtimeMs || 0}|${stat?.size || 0}`;
    if (previewCache.has(cacheKey)) return previewCache.get(cacheKey);

    if (item.kind === 'file' && !isVideo) {
      let iconFile = file;
      if (/\.lnk$/i.test(file)) {
        try {
          const link = shell.readShortcutLink(file);
          iconFile = [link.icon, link.target].find(candidate => candidate && fs.existsSync(candidate)) || file;
        } catch {}
      }
      let iconImage = null;
      if (/\.ico$/i.test(iconFile)) {
        const image = nativeImage.createFromPath(iconFile);
        if (!image.isEmpty()) iconImage = image;
      }
      if (!iconImage) {
        const icon = await app.getFileIcon(iconFile, { size: 'large' }).catch(() => null);
        if (icon && !icon.isEmpty()) iconImage = icon;
      }
      const dataUrl = iconImage ? iconImage.toDataURL() : '';
      if (dataUrl) {
        setBounded(previewCache, cacheKey, dataUrl, 300);
        setBounded(dragIconCache, file, resizePreserveAspect(iconImage, 64), 100);
      }
      return dataUrl;
    }

    let source = file;
    let decoded;
    const isAvif = /\.avif$/i.test(file);
    if (isAvif) {
      decoded = nativeImage.createFromPath(file);
      if (decoded.isEmpty()) decoded = await avifThumbnail(file);
      // Chromium can still display AVIF directly if FFmpeg is unavailable.
      if (decoded.isEmpty() && stat?.size > 0 && stat.size <= 16 * 1024 * 1024) {
        const bytes = await fs.promises.readFile(file).catch(() => null);
        return bytes ? `data:image/avif;base64,${bytes.toString('base64')}` : '';
      }
    } else if (isVideo) {
      const key = createHash('sha256').update(JSON.stringify([file, stat?.mtimeMs || 0, stat?.size || 0])).digest('hex');
      const cacheDir = path.join(app.getPath('userData'), 'chip-thumbnails');
      await fs.promises.mkdir(cacheDir, { recursive: true });
      source = path.join(cacheDir, `${key}.jpg`);
      if (!fs.existsSync(source)) {
        const ffmpeg = require('./inspect').ffmpegPath();
        await new Promise(resolve => execFile(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=320:-1', '-y', source], { timeout: 15000, windowsHide: true }, () => resolve()));
      }
    } else if (stat && stat.size > 200 * 1024) {
      const key = createHash('sha256').update(JSON.stringify([file, stat.mtimeMs, stat.size])).digest('hex');
      const cacheDir = path.join(app.getPath('userData'), 'chip-thumbnails');
      const cachedThumb = path.join(cacheDir, `${key}.png`);
      if (fs.existsSync(cachedThumb)) {
        source = cachedThumb;
      } else {
        const full = nativeImage.createFromPath(file);
        if (!full.isEmpty()) {
          const { width } = full.getSize();
          const resized = width > 320 ? full.resize({ width: 320, quality: 'good' }) : full;
          await fs.promises.mkdir(cacheDir, { recursive: true });
          await fs.promises.writeFile(cachedThumb, resized.toPNG()).catch(() => {});
          const dataUrl = resized.toDataURL();
          setBounded(previewCache, cacheKey, dataUrl, 300);
          setBounded(dragIconCache, file, resizePreserveAspect(resized, 64), 100);
          return dataUrl;
        }
      }
    }

    const image = decoded || nativeImage.createFromPath(source);
    if (image.isEmpty()) return '';
    const { width } = image.getSize();
    const resized = width > 320 ? image.resize({ width: 320, quality: 'good' }) : image;
    const dataUrl = resized.toDataURL();
    setBounded(previewCache, cacheKey, dataUrl, 300);
    setBounded(dragIconCache, file, resizePreserveAspect(resized, 64), 100);
    return dataUrl;
  });
  ipcMain.handle('backpack:action', async (event, action, input) => {
    guard(event);
    try {
      if ((nativeDragActive || transferActive || deleteActive) && action !== 'icon') throw Error('Сначала завершите операцию с файлами.');
      if (action === 'capture' || action === 'paste') await capture(false, input?.tabId, input?.move === true);
      else if (action === 'addShortcut') {
        const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
          title: 'Выберите папку для ссылки', buttonLabel: 'Подключить папку', properties: ['openDirectory'],
        });
        if (picked.canceled || !picked.filePaths.length) return { ok:true, canceled:true };
        if (nativeDragActive || transferActive || deleteActive) throw Error('Сначала завершите операцию с файлами.');
        const tab = store.linkFolder(picked.filePaths[0]);
        invalidateCache();
        changed();
        syncWatchers();
        return { ok: true, tab };
      }
      else if (action === 'undoDrag') {
        return undoRelease(input?.undoId);
      }
      else if (action === 'folderTarget') {
        return {ok:true,desktop:require('./window-pin').desktopAtCursor()};
      }
      else if (action === 'desktopFolder') {
        const tab=loadFresh().tabs.find(t=>t.id===input?.id && (t.folder || t.linkedPath));
        if(!tab)throw Error('Папка не найдена');
        const {x,y,width,height}=input;
        if(![x,y,width,height].every(Number.isFinite))throw Error('Некорректный размер окна');
        require('./widget-windows').showFolder(tab.id,{x,y,width,height});
        return {ok:true};
      }
      else if (action === 'folder') {
        const tabs = getCachedState().tabs;
        const group = tabs.find(tab => tab.id === input?.tabId) || tabs.find(tab=>tab.id==='main');
        const directory = input?.all ? root() : store.directoryFor(group);
        if (input?.all || !group.linkedPath) await fs.promises.mkdir(directory, { recursive: true });
        const error = await shell.openPath(directory);
        if (error) throw Error(error);
      }
      else if (action === 'watch') { store.setWatch(input); invalidateCache(); last = ''; changed(); }
      else if (action === 'createTab') {
        const tab = store.createTab(input?.name, input?.parentId || null);
        invalidateCache();
        changed();
        syncWatchers();
        return { ok: true, tab };
      }
      else if (action === 'reorderTab') {
        store.reorderTab(input?.id, input?.before);
        invalidateCache(); changed();
        return {ok:true};
      }
      else if (action === 'moveTab') {
        const tab = store.moveTab(input?.id, input?.parentId || null);
        invalidateCache();
        changed();
        return { ok: true, tab };
      }
      else if (action === 'renameTab') {
        closeWatchers();
        try {
          store.renameTab(input?.id, input?.name);
          invalidateCache();
          changed();
        } finally {
          syncWatchers();
        }
      }
      else if (action === 'deleteTab') {
        closeWatchers();
        let result;
        try {
          result = store.deleteTab(input?.id);
          invalidateCache();
          changed();
        } finally {
          syncWatchers();
        }
        return { ok: true, ...result };
      }
      else {
        const currentState = loadFresh();
        const selection = resolveSelection(currentState, input, currentState.items.find(entry => entry.id === input?.id));
        const item = currentState.items.find(entry => entry.id === input?.id) || selection[0];
        if (!item) throw Error('Чип не найден.');
        const file = store.file(item);
        if (action === 'imageSize') {
          if (!/\.(png|jpe?g|gif|webp|bmp|avif|ico)$/i.test(file)) return {ok:false};
          const image=nativeImage.createFromPath(file);
          return image.isEmpty()?{ok:false}:{ok:true,...image.getSize()};
        }
        if (action === 'readText') return {ok:true,text:store.readText(item.id)};
        if (action === 'writeText') { store.writeText(item.id,input.text); invalidateCache(); changed(); }
        else if (action === 'delete') {
          deleteActive=true;
          try {
            for (const entry of selection) {
              const target = store.file(entry);
              if (fs.existsSync(target)) await shell.trashItem(target);
              store.forget(entry.id);
            }
          } finally {deleteActive=false;}
          invalidateCache();
          changed();
        }
        else if (action === 'rename') { store.rename(item.id, input.name); invalidateCache(); changed(); }
        else if (action === 'pin') { const pinned = store.togglePin(item.id); invalidateCache(); changed(); return { ok: true, pinned }; }
        else if (action === 'copyToTab') {
          await transferOnDisk('add',{files:selection.map(entry => store.file(entry)), tabId:input.tabId});
          invalidateCache();
          changed();
        }
        else if (action === 'moveToTab') {
          await transferOnDisk('moveManyToTab',selection.map(entry=>entry.id),input.tabId);
          invalidateCache();
          changed();
        }
        else if (action === 'desktop' || action === 'moveToDirectory') {
          let directory = app.getPath('desktop');
          if (action === 'moveToDirectory') {
            const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties: ['openDirectory'], title: 'Куда переместить файл' });
            if (picked.canceled || !picked.filePaths[0]) return { ok: true, canceled: true };
            directory = picked.filePaths[0];
          }
          await transferOnDisk('exportMany',selection.map(entry=>entry.id),directory,{copy:input.copy===true});
          invalidateCache();
          changed();
          if (!input.copy) sendReaction('take');
          return { ok: true, count: selection.length, copied: input.copy === true };
        }
        else if (action === 'move') { store.move(item.id, input.before); invalidateCache(); changed(); }
        else if (action === 'tags') { store.update(item.id, input.tags); invalidateCache(); changed(); }
        else if (action === 'take') {
          const taken = { ...item, path: file };
          changed();
          sendToChat(taken);
          sendReaction('attach');
          return { ok: true, item: taken };
        }
        else if (action === 'icon') {
          const icon = await app.getFileIcon(file, { size: 'large' }).catch(() => null);
          return { ok: true, url: icon?.toDataURL() || '' };
        }
        else if (action === 'reveal') { shell.showItemInFolder(file); }
        else if (action === 'cut') {
          const files = selection.map(entry => store.file(entry));
          if (files.some(target => !fs.existsSync(target))) throw Error('Файл на носителе не найден.');
          if (process.platform === 'win32') await require('./file-clipboard').write(files, true);
          else await require('./file-clipboard').write(files, false);
          return { ok: true, count: files.length };
        }
        else if (action === 'copy') {
          if (selection.length === 1 && item.kind === 'link' && process.platform === 'win32') {
            await require('./file-clipboard').write([file],false,{text:item.text});
          } else if (selection.length === 1 && (item.kind === 'text' || item.kind === 'link')) {
            await clipboard.writeText(item.text);
          } else if (process.platform === 'win32') {
            const files = selection.map(entry => store.file(entry));
            if (files.some(target => !fs.existsSync(target))) throw Error('Файл на носителе не найден.');
            const isSingleImage = selection.length === 1 && /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(file);
            await require('./file-clipboard').write(files, false, { includeImage: isSingleImage });
          } else if (selection.length > 1) {
            await require('./file-clipboard').write(selection.map(entry => store.file(entry)), false);
          } else {
            const image = /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(file) ? nativeImage.createFromPath(file) : null;
            if (image && !image.isEmpty()) await clipboard.write([new ClipboardItem({ 'image/png': new Blob([image.toPNG()], { type: 'image/png' }) })]);
            else await require('./file-clipboard').write([file], false);
          }
          return { ok: true, count: selection.length };
        } else if (action === 'open') {
          if (!input.system && item.kind === 'link' && /^https?:\/\/[^\s]+$/i.test(item.text.trim())) await require('./browser-routing').open(item.text.trim());
          else { const error = await shell.openPath(file); if (error) throw Error(error); }
        }
        else throw Error('Неизвестное действие.');
      }
      return { ok: true };
    } catch (error) { return { ok: false, error: error.message }; }
  });

  ipcMain.on('backpack:drag', (event, request) => {
    try {
      guard(event);
      if (pendingDrag) return;
      if (transferActive || deleteActive) throw Error('Сначала завершите операцию с файлами.');
      let items=[],files;
      if (request?.folderId) {
        const folder=loadFresh().tabs.find(t=>t.id===request.folderId && t.folder);
        if(!folder)throw Error('Папка не найдена');
        const target=fs.realpathSync(path.join(root(),folder.folder));
        if(path.dirname(target)!==fs.realpathSync(root()) || !fs.statSync(target).isDirectory())throw Error('Недоступная папка');
        files=[target];
      } else {
        const ids = new Set(Array.isArray(request?.ids) ? request.ids.slice(0, 100) : [request]);
        items = getCachedState().items.filter(item => ids.has(item.id));
        if (!items.length || items.length < ids.size) {
          items = loadFresh().items.filter(item => ids.has(item.id));
        }
        if (!items.length) throw Error('Чип не найден.');
        files = items.map(item => store.file(item));
      }
      if (files.some(file => !fs.existsSync(file))) throw Error('Файл на носителе не найден.');

      let icon = dragIconCache.get(files[0]);
      if (!icon || icon.isEmpty()) {
        const picture = typeof request?.icon === 'string' && request.icon.length < 1_000_000 && request.icon.startsWith('data:image/png;base64,')
          ? nativeImage.createFromDataURL(request.icon) : null;
        icon = picture && !picture.isEmpty() ? resizePreserveAspect(picture, 64) : getFallbackDragIcon();
      }

      pendingDrag = { sender: event.sender, items, files, folderId:request?.folderId, copy:request?.copy===true,waiters:[],onDestroyed: () => finishDrag() };
      nativeDragActive = true;
      event.sender.once('destroyed', pendingDrag.onDestroyed);

      let win = null;
      try { win = BrowserWindow.fromWebContents(event.sender); } catch {}
      const winBounds = dragTestHooks.winBounds !== undefined
        ? dragTestHooks.winBounds
        : (win && !win.isDestroyed() ? win.getBounds() : null);
      const getCursor = dragTestHooks.getCursorScreenPoint || (() => screen.getCursorScreenPoint());
      const now = dragTestHooks.now || Date.now;
      const startCursor = getCursor();
      const startedAt = now();
      keyState.clearLatch();

      // The Windows shell can choose the preferred move effect across volumes.
      // Synthetic drags and non-Windows platforms still use Electron's API.
      const link = items.length===1 && items[0].kind==='link' ? items[0].text : undefined;
      // Grid gestures already hold capture in Chromium. Start the OS drag on
      // that same window instead of transferring capture to the STA helper.
      const shellDrag = !request?.fromGrid && process.platform === 'win32' &&
        !dragTestHooks.keyState && keyState.readDragModifiers().lmbDown;
      const native = shellDrag ? windowsFileDrag.drag(files, request?.copy === true, link) : null;
      if (native) {
        const current = pendingDrag;
        native.then(result => {
          if (pendingDrag !== current) return;
          dragTimeout = setTimeout(() => {
            if (pendingDrag === current) finishDrag(result);
          },75);
        });
        return;
      }

      event.sender.startDrag({ file: files[0], files, icon });

      if (pendingDrag?.sender === event.sender) {
        if (process.platform === 'win32') {
          let leftWindow = false;
          let sawEscape = false;
          let sawRmb = false;
          let lastCtrl = request?.copy === true;
          const isInsideWin = pt => Boolean(winBounds
            && pt.x >= winBounds.x - 4
            && pt.x <= winBounds.x + winBounds.width + 4
            && pt.y >= winBounds.y - 4
            && pt.y <= winBounds.y + winBounds.height + 4);

          const evaluateAndFinish = () => {
            if (pendingDrag?.sender !== event.sender) return;
            const mods = keyState.readDragModifiers();
            const endCursor = getCursor();
            sawEscape ||= mods.escPressed;
            sawRmb ||= mods.rmbPressed;
            const anyGone = files.some(file => !fs.existsSync(file));
            const insideSelf = isInsideWin(endCursor);
            const tooShort = !leftWindow
              && (now() - startedAt < 60)
              && Math.hypot(endCursor.x - startCursor.x, endCursor.y - startCursor.y) < 12;
            const wasCopy = request?.copy === true || lastCtrl || mods.ctrlHeld;

            if (anyGone) finishDrag({ effect: 'move', copy: false });
            else if (sawEscape || sawRmb || insideSelf || tooShort) finishDrag({ effect: 'none', copy: true });
            else if (wasCopy) finishDrag({ effect: 'copy', copy: true });
            else finishDrag({ effect: 'move', copy: false });
          };

          const initialMods = keyState.readDragModifiers();
          sawEscape ||= initialMods.escPressed;
          sawRmb ||= initialMods.rmbPressed;
          if (initialMods.lmbDown) lastCtrl = request?.copy === true || initialMods.ctrlHeld;

          if (initialMods.lmbDown) {
            dragPollTimer = setInterval(() => {
              if (pendingDrag?.sender !== event.sender) {
                clearInterval(dragPollTimer);
                dragPollTimer = null;
                return;
              }
              const cur = getCursor();
              if (!isInsideWin(cur)) leftWindow = true;
              const mods = keyState.readDragModifiers();
              sawEscape ||= mods.escPressed;
              sawRmb ||= mods.rmbPressed;
              if (mods.lmbDown) lastCtrl = request?.copy === true || mods.ctrlHeld;
              if (!mods.lmbDown || sawEscape || sawRmb || (now() - startedAt > 60000)) {
                clearInterval(dragPollTimer);
                dragPollTimer = null;
                dragTimeout = setTimeout(evaluateAndFinish, dragTestHooks.settleMs ?? 50);
                if (typeof dragTimeout.unref === 'function') dragTimeout.unref();
              }
            }, 25);
            if (typeof dragPollTimer.unref === 'function') dragPollTimer.unref();
          } else {
            dragTimeout = setTimeout(evaluateAndFinish, dragTestHooks.settleMs ?? 50);
          }
        } else {
          dragTimeout = setTimeout(() => finishDrag(files.every(file => !fs.existsSync(file)) ? { effect: 'move' } : {}), 200);
        }
      }
    } catch (error) {
      const active = pendingDrag?.sender === event.sender;
      if (active) finishDrag();
      if (!event.sender.isDestroyed()) {
        event.sender.send('backpack:error', error.message);
        if (!active) event.sender.send('backpack:dragDone', 'Error');
      }
    }
  });
  ipcMain.on('backpack:dragFinish', (event, result) => {
    guard(event);
    if (process.platform !== 'win32' && pendingDrag?.sender === event.sender) finishDrag(result);
  });

  app.on('before-quit', () => {
    windowsFileDrag.stop();
    closeWatchers();
    flushPendingReleases();
  });
}

function finishDrag(result = {}) {
  const pending = pendingDrag;
  if (!pending) return;
  pending.sender.removeListener('destroyed', pending.onDestroyed);
  clearTimeout(dragTimeout);
  dragTimeout = null;
  clearInterval(dragPollTimer);
  dragPollTimer = null;
  pendingDrag = null;
  nativeDragActive = false;
  let effect = result?.effect === 'move' || result?.effect === 'copy' ? result.effect : 'none';
  let removed = false;
  try {
    if (effect === 'move' && result.confirmedMove && !pending.internalTarget) {
      const remaining = pending.items.filter((item,index)=>!item.linkedPath && fs.existsSync(pending.files[index]));
      if (remaining.length) {
        const undoId = scheduleRelease(remaining,remaining.map(item=>store.file(item)));
        if (!pending.sender.isDestroyed()) pending.sender.send('backpack:undoReady',{undoId});
        removed = true;
      }
    }
    for (const [index, item] of pending.items.entries()) {
      // External drop targets often read files asynchronously. Keep managed sources in place
      // unless the operating system actually moved the file out of the chip folder.
      if (!fs.existsSync(pending.files[index])) {
        store.forget(item.id);
        removed = true;
      }
    }
    const folderMoved=pending.folderId && !fs.existsSync(pending.files[0]);
    if(folderMoved)store.deleteTab(pending.folderId);
    if (removed || folderMoved) {
      effect='move';
      invalidateCache();
      if(folderMoved)syncWatchers();
      changed();
      sendReaction('take');
    }
  } catch (error) {
    if (!pending.sender.isDestroyed()) pending.sender.send('backpack:error', error.message);
  }
  if (!pending.sender.isDestroyed()) {
    if(result?.error)pending.sender.send('backpack:error',result.error);
    pending.sender.send('backpack:dragDone', effect);
  }
  for(const resolve of pending.waiters)resolve();
}

function setDragTestHooks(hooks = {}) {
  keyState = hooks.keyState || require('./win-key-state');
  releaseGraceMs = Number.isFinite(hooks.graceMs) ? hooks.graceMs : RELEASE_GRACE_MS;
  dragTestHooks = hooks || {};
}

function inventoryVideo(id) {
  const item = getCachedState().items.find(entry=>entry.id===id);
  if (!item || item.directory || !/\.(?:mp4|webm|mov|mkv|avi|wmv|m4v)$/i.test(item.name)) return null;
  try {
    const target = fs.realpathSync(store.file(item));
    const base = item.linkedPath ? store.directoryFor(item) : root();
    const delta = path.relative(fs.realpathSync(base),target);
    if (!delta || delta === '..' || delta.startsWith('..'+path.sep) || path.isAbsolute(delta)) return null;
    return fs.statSync(target).isFile() ? target : null;
  } catch { return null; }
}

module.exports = { register, open, toggle, visible, raisePinned, root, setRoot, ownsDrag, finishDrag, setDragTestHooks, flushPendingReleases, inventoryVideo };
