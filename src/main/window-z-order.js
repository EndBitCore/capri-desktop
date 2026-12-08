'use strict';

let api;
function nativeApi() {
  if (api !== undefined) return api;
  api = null;
  if (process.platform !== 'win32') return api;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const dwm = koffi.load('dwmapi.dll');
    koffi.struct('CapriZOrderRect', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    api = {
      previous: user32.func('uintptr_t __stdcall GetWindow(uintptr_t hwnd, uint32 command)'),
      visible: user32.func('bool __stdcall IsWindowVisible(uintptr_t hwnd)'),
      minimized: user32.func('bool __stdcall IsIconic(uintptr_t hwnd)'),
      owner: user32.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32 *pid)'),
      attribute: dwm.func('int32 __stdcall DwmGetWindowAttribute(uintptr_t hwnd, uint32 attribute, _Out_ uint32 *value, uint32 size)'),
      bounds: dwm.func('int32 __stdcall DwmGetWindowAttribute(uintptr_t hwnd, uint32 attribute, _Out_ CapriZOrderRect *value, uint32 size)'),
    };
  } catch { /* use the Electron fallback */ }
  return api;
}

function behindAnotherApp(win) {
  const native = nativeApi();
  if (!native) return true;
  const handle = win.getNativeWindowHandle();
  let hwnd = handle.length >= 8 ? handle.readBigUInt64LE(0) : handle.readUInt32LE(0);
  const area = {};
  if (native.bounds(hwnd, 9, area, 16) !== 0) return true; // DWMWA_EXTENDED_FRAME_BOUNDS
  const pid = [0];
  const cloaked = [0];
  const other = {};
  // Walk the windows above this one, even if they appeared without taking focus.
  for (let i = 0; i < 80; i++) {
    hwnd = native.previous(hwnd, 3); // GW_HWNDPREV
    if (!hwnd) return false;
    if (!native.visible(hwnd) || native.minimized(hwnd)) continue;
    if (!native.owner(hwnd, pid) || pid[0] === process.pid) continue;
    if (native.attribute(hwnd, 14, cloaked, 4) === 0 && cloaked[0]) continue; // DWMWA_CLOAKED
    if (native.bounds(hwnd, 9, other, 16) !== 0) continue;
    if (Math.max(area.left, other.left) < Math.min(area.right, other.right) &&
        Math.max(area.top, other.top) < Math.min(area.bottom, other.bottom)) return true;
  }
  return true;
}

module.exports = { behindAnotherApp };
