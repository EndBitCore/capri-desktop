'use strict';

const pinned = new Map();
let edgeTimer;
let api;
function native() {
  if (api || process.platform !== 'win32') return api;
  const koffi = require('koffi');
  const user = koffi.load('user32.dll');
  const dwm = koffi.load('dwmapi.dll');
  api = {
    cursor: user.func('bool __stdcall GetCursorPos(void *)'),
    atPoint: user.func('intptr_t __stdcall WindowFromPoint(int64_t)'),
    ancestor: user.func('intptr_t __stdcall GetAncestor(intptr_t, uint32_t)'),
    position: user.func('bool __stdcall SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint32_t)'),
    className: user.func('int __stdcall GetClassNameW(intptr_t, void *, int)'),
    foreground: user.func('intptr_t __stdcall GetForegroundWindow()'),
    find: user.func('intptr_t __stdcall FindWindowExW(intptr_t, intptr_t, str16, str16)'),
    visible: user.func('bool __stdcall IsWindowVisible(intptr_t)'),
    rect: user.func('bool __stdcall GetWindowRect(intptr_t, void *)'),
    monitor: user.func('intptr_t __stdcall MonitorFromWindow(intptr_t, uint32_t)'),
    monitorInfo: user.func('bool __stdcall GetMonitorInfoW(intptr_t, void *)'),
    adjacent: user.func('intptr_t __stdcall GetWindow(intptr_t, uint32_t)'),
    show: user.func('bool __stdcall ShowWindow(intptr_t, int)'),
    keyState: user.func('int16_t __stdcall GetAsyncKeyState(int)'),
    style: user.func('int32_t __stdcall GetWindowLongW(intptr_t, int)'),
    setStyle: user.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t, int, intptr_t)'),
    pid: user.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t, _Out_ uint32_t *)'),
    read: dwm.func('int32_t __stdcall DwmGetWindowAttribute(intptr_t, uint32_t, _Out_ uint32_t *, uint32_t)'),
    write: dwm.func('int32_t __stdcall DwmSetWindowAttribute(intptr_t, uint32_t, uint32_t *, uint32_t)')
  };
  return api;
}
// Electron's skipTaskbar controls taskbar buttons, but Windows can still list
// an owned popup in Alt+Tab/Task View. WS_EX_TOOLWINDOW removes that shell card.
function makeToolWindow(win) {
  if (!win?.getNativeWindowHandle || process.platform !== 'win32' || win.isDestroyed?.()) return false;
  const api = native();
  if (!api) return false;
  const handle = win.getNativeWindowHandle();
  const hwnd = handle.length >= 8 ? handle.readBigUInt64LE(0) : handle.readUInt32LE(0);
  const exStyle = api.style(hwnd, -20); // GWL_EXSTYLE
  const toolStyle = (exStyle | 0x80) & ~0x40000; // TOOLWINDOW, clear APPWINDOW
  if (exStyle === toolStyle) return true;
  api.setStyle(hwnd, -20, toolStyle);
  api.position(hwnd, 0, 0, 0, 0, 0, 0x27); // FRAMECHANGED without moving, sizing or activating
  return true;
}
function restoreWidget(win) {
  native().show(win.getNativeWindowHandle().readUInt32LE(), 4); // SW_SHOWNOACTIVATE
}
// RustyFiles creates one tool window per monitor. Its file manager and dock
// also use GPUI, so require the shell PID, non-topmost style and monitor bounds.
function rustyDesktop(api, handle, dock) {
  if (!dock || !handle || !api.visible(handle) || (api.style(handle,-20) & 0x88) !== 0x80) return false;
  if (owner(handle) !== owner(dock)) return false;
  const rect = Buffer.alloc(16), info = Buffer.alloc(40);
  info.writeUInt32LE(40);
  if (!api.rect(handle,rect) || !api.monitorInfo(api.monitor(handle,0),info)) return false;
  return [0,4,8,12].every(i => Math.abs(rect.readInt32LE(i)-info.readInt32LE(i+4)) <= 2);
}
function desktopHost(api) {
  const dock = api.find(0,0,'rustyfiles.DockBackdropGlass',null) || api.find(0,0,'rustyfiles.DockCorner',null);
  if (dock) {
    for (let h=api.find(0,0,'GPUI::Window',null); h; h=api.find(0,h,'GPUI::Window',null)) {
      if (rustyDesktop(api,h,dock)) return h;
    }
  }
  const progman = api.find(0,0,'Progman',null);
  if (progman && api.find(progman,0,'SHELLDLL_DefView',null)) return progman;
  for (let h=api.find(0,0,'WorkerW',null); h; h=api.find(0,h,'WorkerW',null)) {
    if (api.find(h,0,'SHELLDLL_DefView',null)) return h;
  }
  return 0;
}
function isDesktop(api,handle) {
  const name = Buffer.alloc(128);
  const length = api.className(handle,name,64);
  const cls = name.toString('utf16le',0,length*2);
  return cls==='WorkerW' || cls==='Progman' || (cls==='GPUI::Window' &&
    rustyDesktop(api,handle,api.find(0,0,'rustyfiles.DockBackdropGlass',null) || api.find(0,0,'rustyfiles.DockCorner',null)));
}
// Keep a contiguous band immediately above the desktop icons. HWND_BOTTOM
// can put windows behind the wallpaper. Re-resolve the host after Explorer restarts.
function dockWidgets(widgets) {
  const api = native();
  if (!api || !widgets.length) return;
  const host = desktopHost(api);
  if (!host) return;
  const pending = new Set(widgets.map(w => w.getNativeWindowHandle().readUInt32LE()));
  // Electron can retain renderer focus after another process takes foreground.
  // Leave only the actual foreground editor above regular applications.
  pending.delete(api.foreground());
  if (!pending.size) return;
  let above = api.adjacent(host, 3); // GW_HWNDPREV
  while (pending.delete(above)) above = api.adjacent(above, 3);
  for (const handle of pending) {
    api.position(handle, above, 0, 0, 0, 0, 0x213);
  }
}
function desktop(win) {
  if (!win?.getNativeWindowHandle || process.platform !== 'win32') return;
  dockWidgets([win]);
}
function desktopAtCursor() {
  const api = native();
  if (!api) return false;
  const point = Buffer.alloc(8);
  if (!api.cursor(point)) return false;
  const hit = api.atPoint(point.readBigInt64LE());
  return isDesktop(api,api.ancestor(hit,2));
}
function desktopFocused() {
  const api = native();
  if (!api) return false;
  return isDesktop(api,api.foreground());
}
function belowWindow(win, above) {
  if (process.platform !== 'win32') return;
  const handle = win.getNativeWindowHandle().readUInt32LE();
  const aboveHandle = above.getNativeWindowHandle().readUInt32LE();
  native().position(handle, aboveHandle, 0, 0, 0, 0, 0x13);
}
function owner(handle) {
  const pid = [0];
  native().pid(handle, pid);
  return pid[0];
}
function release(handle) {
  const saved = pinned.get(handle);
  if (!saved) return;
  pinned.delete(handle);
  saved.edge?.destroy();
  if (!pinned.size) {
    clearInterval(edgeTimer);
    edgeTimer = undefined;
  }
  if (owner(handle) !== saved.pid) return;
  const win = native();
  win.position(handle, saved.top ? -1 : -2, 0, 0, 0, 0, 0x13);
  win.write(handle, 34, [saved.border], 4);
}
function refreshPinnedWindows() {
  const win = native();
  for (const [handle, saved] of pinned) {
    if (owner(handle) !== saved.pid) {
      release(handle);
      continue;
    }
    if (!saved.edge) continue;
    try {
      if (win.visible(handle)) saved.edge.refresh();
      else saved.edge.hide();
    } catch (error) {
      saved.edge.destroy();
      saved.edge = null;
      console.warn('[capri] Pin edge unavailable:', error.message);
    }
  }
}
function toggle() {
  const win = native();
  if (!win) return;
  const handle = win.foreground();
  const pid = owner(handle);
  if (!pid || pid === process.pid) return;
  if (pinned.get(handle)?.pid === pid) { release(handle); return false; }
  const border = [0xffffffff];
  if (win.read(handle, 34, border, 4) !== 0) border[0] = 0xffffffff;
  const top = Boolean(win.style(handle, -20) & 8);
  if (!win.position(handle, -1, 0, 0, 0, 0, 0x13)) return;
  const saved = {pid, top, border:border[0]};
  pinned.set(handle, saved);
  // DWMWA_COLOR_NONE suppresses the system border while the two strips are visible.
  win.write(handle, 34, [0xfffffffe], 4);
  try {
    saved.edge = require('./pin-edge').createPinEdge(handle);
  } catch (error) {
    console.warn('[capri] Pin edge unavailable:', error.message);
  }
  if (!edgeTimer) {
    edgeTimer = setInterval(refreshPinnedWindows, 40);
    edgeTimer.unref();
  }
  return true;
}
let listening = false;
function register(app) {
  if (process.platform !== 'win32') return;
  if (listening) return;
  listening = true;
  app.on('will-quit', () => { for (const handle of pinned.keys()) release(handle); });
}
function altPressed(){return Boolean(native()?.keyState(0x12)&0x8000);}
module.exports = {dockWidgets, restoreWidget, makeToolWindow, desktopAtCursor, desktop, desktopFocused, belowWindow, altPressed, toggle, register};
