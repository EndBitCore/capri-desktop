'use strict';

// Two narrow layered Win32 surfaces. They have no content, input or taskbar entry.
let api;
function native() {
  if (api) return api;
  const koffi = require('koffi');
  const user = koffi.load('user32.dll');
  const gdi = koffi.load('gdi32.dll');
  const dwm = koffi.load('dwmapi.dll');
  api = {
    create: user.func('intptr_t __stdcall CreateWindowExW(uint32, str16, str16, uint32, int, int, int, int, intptr_t, intptr_t, intptr_t, void *)'),
    destroy: user.func('bool __stdcall DestroyWindow(intptr_t)'),
    show: user.func('bool __stdcall ShowWindow(intptr_t, int)'),
    position: user.func('bool __stdcall SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint32)'),
    adjacent: user.func('intptr_t __stdcall GetWindow(intptr_t, uint32)'),
    update: user.func('bool __stdcall UpdateLayeredWindow(intptr_t, intptr_t, void *, void *, intptr_t, void *, uint32, void *, uint32)'),
    dpi: user.func('uint32 __stdcall GetDpiForWindow(intptr_t)'),
    minimized: user.func('bool __stdcall IsIconic(intptr_t)'),
    maximized: user.func('bool __stdcall IsZoomed(intptr_t)'),
    bounds: dwm.func('int32 __stdcall DwmGetWindowAttribute(intptr_t, uint32, void *, uint32)'),
    dc: gdi.func('intptr_t __stdcall CreateCompatibleDC(intptr_t)'),
    deleteDC: gdi.func('bool __stdcall DeleteDC(intptr_t)'),
    bitmap: gdi.func('intptr_t __stdcall CreateBitmap(int, int, uint32, uint32, void *)'),
    select: gdi.func('intptr_t __stdcall SelectObject(intptr_t, intptr_t)'),
    deleteObject: gdi.func('bool __stdcall DeleteObject(intptr_t)'),
  };
  return api;
}

function edgeBounds(rect, dpi) {
  const offset = Math.max(1, Math.round(6 * dpi / 96));
  const inset = Math.max(1, Math.round(3 * dpi / 96));
  const width = rect.right - rect.left;
  const height = rect.bottom - rect.top;
  return [
    { x: rect.right - inset, y: rect.top + offset, width: offset + inset, height },
    { x: rect.left + offset, y: rect.bottom - inset, width: width - offset - inset, height: offset + inset },
  ];
}

function createStrip(win) {
  // NOACTIVATE | LAYERED | TOOLWINDOW | TRANSPARENT, WS_POPUP.
  const hwnd = win.create(0x080800a0, 'STATIC', '', 0x80000000, 0, 0, 1, 1, 0, 0, 0, null);
  if (!hwnd) throw Error('Cannot create pin edge');
  return { hwnd, width: 0, height: 0 };
}

function paint(win, strip, area) {
  const { width, height } = area;
  const dc = win.dc(0);
  if (!dc) throw Error('Cannot create pin edge DC');
  let bitmap, previous;
  try {
    const pixels = Buffer.alloc(width * height * 4);
    pixels.fill(Buffer.from([0xff, 0x2b, 0x6e, 0xff])); // #6E2BFF, BGRA
    bitmap = win.bitmap(width, height, 1, 32, pixels);
    if (!bitmap) throw Error('Cannot create pin edge bitmap');
    previous = win.select(dc, bitmap);
    if (!previous) throw Error('Cannot select pin edge bitmap');
    const size = Buffer.alloc(8);
    size.writeInt32LE(width, 0);
    size.writeInt32LE(height, 4);
    const blend = Buffer.from([0, 0, 255, 0]); // AC_SRC_OVER, opaque
    if (!win.update(strip.hwnd, 0, null, size, dc, Buffer.alloc(8), 0, blend, 2)) {
      throw Error('Cannot update pin edge');
    }
    strip.width = width;
    strip.height = height;
  } finally {
    if (previous) win.select(dc, previous);
    if (bitmap) win.deleteObject(bitmap);
    win.deleteDC(dc);
  }
}

function createPinEdge(handle) {
  const win = native();
  const strips = [];
  const rect = Buffer.alloc(16);
  const cloaked = Buffer.alloc(4);
  let visible = false;
  let last = '';
  function hide() {
    if (visible) for (const strip of strips) win.show(strip.hwnd, 0);
    visible = false;
    last = '';
  }
  function destroy() {
    for (const strip of strips) win.destroy(strip.hwnd);
    strips.length = 0;
  }
  function refresh() {
    if (win.minimized(handle) || win.maximized(handle) ||
        (win.bounds(handle, 14, cloaked, 4) === 0 && cloaked.readUInt32LE(0)) ||
        win.bounds(handle, 9, rect, 16) !== 0) return hide();
    const [left, top, right, bottom] = [0, 4, 8, 12].map(i => rect.readInt32LE(i));
    const dpi = win.dpi(handle) || 96;
    const key = [left, top, right, bottom, dpi].join(',');
    let above = win.adjacent(handle, 3); // GW_HWNDPREV
    const inPlace = strips.some(strip => strip.hwnd === above);
    if (last === key && inPlace) return;
    while (strips.some(strip => strip.hwnd === above)) above = win.adjacent(above, 3);
    const edges = edgeBounds({left, top, right, bottom}, dpi);
    if (edges.some(area => area.width <= 0 || area.height <= 0 || area.width > 32768 || area.height > 32768)) return hide();
    edges.forEach((area, index) => {
      const strip = strips[index];
      if (strip.width !== area.width || strip.height !== area.height) paint(win, strip, area);
      // Overlap the visible edge so the shadow cannot leave a gap.
      if (!win.position(strip.hwnd, above || -1, area.x, area.y, 0, 0, 0x251)) throw Error('Cannot position pin edge');
      above = strip.hwnd;
    });
    visible = true;
    last = key;
  }
  try {
    strips.push(createStrip(win));
    strips.push(createStrip(win));
    refresh();
    return { refresh, hide, destroy };
  } catch (error) {
    destroy();
    throw error;
  }
}

module.exports = { createPinEdge, edgeBounds };
