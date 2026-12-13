'use strict';
const path = require('node:path');

// Temporary effect windows only: the character's normal viewport stays on one monitor.
class FarewellScreens {
  constructor({ BrowserWindow, ipcMain, displays, timeout = 1800 }) {
    Object.assign(this, { BrowserWindow, ipcMain, displays, timeout });
    this.windows = new Map();
    this.ready = new Set();
    this.finished = new Set();
    this.onReady = event => {
      if (!this.windows.has(event.sender.id)) return;
      this.ready.add(event.sender.id);
      if (this.ready.size === this.windows.size) this.prepared?.();
    };
    this.onDone = event => {
      if (!this.ready.has(event.sender.id)) return;
      this.finished.add(event.sender.id);
      if (this.finished.size === this.ready.size) this.completed?.(true);
    };
    ipcMain.on('farewell-screen:ready', this.onReady);
    ipcMain.on('farewell-screen:done', this.onDone);
  }

  prepare() {
    if (this.preparation) return this.preparation;
    this.preparation = new Promise(resolve => {
      let timer;
      const finish = () => { clearTimeout(timer); resolve(this.ready.size); };
      this.prepared = finish;
      for (const display of this.displays()) {
        const win = new this.BrowserWindow({
          ...display.bounds, transparent: true, backgroundColor: '#00000000', frame: false,
          show: false, focusable: false, skipTaskbar: true, hasShadow: false,
          resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
          alwaysOnTop: true, type: process.platform === 'win32' ? 'toolbar' : undefined,
          webPreferences: { preload: path.join(__dirname, 'farewell-preload.js'), contextIsolation: true,
            sandbox: true, nodeIntegration: false, backgroundThrottling: false },
        });
        this.windows.set(win.webContents.id, { win, bounds: display.bounds });
        win.setIgnoreMouseEvents(true);
        win.setAlwaysOnTop(true, 'screen-saver');
        win.loadURL('capri://app/src/renderer/farewell.html').catch(() => {});
      }
      timer = setTimeout(finish, this.timeout);
      if (!this.windows.size) finish();
    });
    return this.preparation;
  }

  run({ still = false, sound = 0, onCovered } = {}) {
    if (this.running) return this.running;
    this.running = (async () => {
      await this.prepare().catch(() => 0);
      if (!this.ready.size) return false;
      return new Promise(resolve => {
        let timer, coverTimer;
        this.completed = result => { clearTimeout(timer); clearTimeout(coverTimer); resolve(result); };
        const startAt = Date.now() + 120;
        let first = true;
        for (const id of this.ready) {
          const { win, bounds } = this.windows.get(id);
          if (win.isDestroyed()) { this.finished.add(id); continue; }
          // Windows may constrain a newly created window to the work area: cover the taskbar too.
          win.setBounds(bounds);
          win.showInactive();
          win.moveTop();
          win.webContents.send('farewell-screen:start', { startAt, still, sound: first ? sound : 0 });
          first = false;
        }
        timer = setTimeout(() => this.completed(true), 2200);
        if(onCovered&&first===false)coverTimer=setTimeout(onCovered,120+(still?60:230));
        if (this.finished.size === this.ready.size) this.completed(true);
      });
    })();
    return this.running;
  }

  owns(win) {
    return [...this.windows.values()].some(entry => entry.win === win);
  }

  dispose() {
    this.completed?.(false);
    this.prepared?.();
    this.ipcMain.removeListener('farewell-screen:ready', this.onReady);
    this.ipcMain.removeListener('farewell-screen:done', this.onDone);
    for (const { win } of this.windows.values()) if (!win.isDestroyed()) win.destroy();
    this.windows.clear(); this.ready.clear();
  }
}
module.exports = { FarewellScreens };
