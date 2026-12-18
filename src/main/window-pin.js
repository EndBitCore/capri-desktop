'use strict';

const pinned = new Map();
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
    adjacent: user.func('intptr_t __stdcall GetWindow(intptr_t, uint32_t)'),
    show: user.func('bool __stdcall ShowWindow(intptr_t, int)'),
    keyState: user.func('int16_t __stdcall GetAsyncKeyState(int)'),
    style: user.func('int32_t __stdcall GetWindowLongW(intptr_t, int)'),
    pid: user.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t, _Out_ uint32_t *)'),
    read: dwm.func('int32_t __stdcall DwmGetWindowAttribute(intptr_t, uint32_t, _Out_ uint32_t *, uint32_t)'),
    write: dwm.func('int32_t __stdcall DwmSetWindowAttribute(intptr_t, uint32_t, uint32_t *, uint32_t)')
  };
  return api;
}
function restoreWidget(win) {
  native().show(win.getNativeWindowHandle().readUInt32LE(), 4); // SW_SHOWNOACTIVATE
}
// Keep a contiguous band immediately above Explorer's desktop icons. HWND_BOTTOM
// can put windows behind the wallpaper. Re-resolve the host after Explorer restarts.
function dockWidgets(widgets) {
  const api = native();
  if (!api || !widgets.length) return;
  let host = api.find(0, 0, 'Progman', null);
  if (!host || !api.find(host, 0, 'SHELLDLL_DefView', null)) {
    host = 0;
    do {
      host = api.find(0, host, 'WorkerW', null);
      if (!host) return;
    } while (!api.find(host, 0, 'SHELLDLL_DefView', null));
  }
  const pending = new Set(widgets.map(w => w.getNativeWindowHandle().readUInt32LE()));
  let above = api.adjacent(host, 3); // GW_HWNDPREV
  while (pending.delete(above)) above = api.adjacent(above, 3);
  for (const handle of pending) {
    api.position(handle, above, 0, 0, 0, 0, 0x213);
  }
}
function desktop(win) {
  if (!win?.getNativeWindowHandle || process.platform !== 'win32') return;
  const handle = win.getNativeWindowHandle().readUInt32LE();
  native().position(handle, 1, 0, 0, 0, 0, 0x13);
}
function desktopAtCursor() {
  const api = native();
  if (!api) return false;
  const point = Buffer.alloc(8), name = Buffer.alloc(128);
  if (!api.cursor(point)) return false;
  const hit = api.atPoint(point.readBigInt64LE());
  const length = api.className(api.ancestor(hit,2),name,64);
  return /^(WorkerW|Progman)$/.test(name.toString('utf16le',0,length*2));
}
function desktopFocused() {
  const api = native();
  if (!api) return false;
  const name = Buffer.alloc(128);
  const length = api.className(api.foreground(), name, 64);
  return /^(WorkerW|Progman)$/.test(name.toString('utf16le', 0, length * 2));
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
  if (owner(handle) !== saved.pid) return;
  const win = native();
  win.position(handle, saved.top ? -1 : -2, 0, 0, 0, 0, 0x13);
  win.write(handle, 34, [saved.border], 4);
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
  pinned.set(handle, {pid, top, border:border[0]});
  win.write(handle, 34, [0xff2b6e], 4);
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
module.exports = {dockWidgets, restoreWidget, desktopAtCursor, desktop, desktopFocused, belowWindow, altPressed, toggle, register};
