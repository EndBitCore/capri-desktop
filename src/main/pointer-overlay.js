'use strict';

// A visible, click-through pointer above every monitor. Windows' normal cursor
// remains intact, so a failed custom cursor cannot leave the user with none.
class PointerOverlay {
  constructor({ BrowserWindow, screen, every = setInterval, cancel = clearInterval } = {}) {
    Object.assign(this, { BrowserWindow, screen, every, cancel });
    this.win = null; this.timer = null; this.active = false;
  }
  start() {
    if (this.active) return true;
    if (!this.BrowserWindow || !this.screen) return false;
    this.active = true;
    const win = this.win = new this.BrowserWindow({ width: 44, height: 48, frame: false, transparent: true,
      backgroundColor: '#00000000', show: false, focusable: false, skipTaskbar: true, alwaysOnTop: true,
      hasShadow: false, resizable: false, webPreferences: { sandbox: true, contextIsolation: true } });
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    const html = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}svg{filter:drop-shadow(0 0 3px #ff3fa4)}</style>'
      + '<svg width="44" height="48" viewBox="0 0 44 48"><path d="M4 4 L8 36 L17 27 L24 42 L31 38 L24 24 L37 23 Z" fill="#ff3fa4" stroke="#fff" stroke-width="2"/></svg>';
    Promise.resolve(win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)).catch(() => { if (this.win === win) this.stop(); });
    const update = () => {
      if (!this.active || win.isDestroyed()) return;
      const p = this.screen.getCursorScreenPoint(); // Electron DIP, across mixed-DPI displays
      win.setPosition(Math.round(p.x - 4), Math.round(p.y - 4), false);
    };
    update();
    win.once('ready-to-show', () => { if (this.active && this.win === win && !win.isDestroyed()) win.showInactive(); });
    this.timer = this.every(update, 40); this.timer?.unref?.();
    return true;
  }
  stop() {
    this.active = false;
    if (this.timer != null) this.cancel(this.timer);
    this.timer = null;
    const win = this.win; this.win = null;
    if (win && !win.isDestroyed()) win.destroy();
  }
  async capture(fn) {
    const win = this.win;
    if (win && !win.isDestroyed()) {
      win.setOpacity(0);
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    try { return await fn(); }
    finally { if (win && this.active && this.win === win && !win.isDestroyed()) win.setOpacity(1); }
  }
}
const pointer = new PointerOverlay(require('electron'));
module.exports = { PointerOverlay, pointer };
