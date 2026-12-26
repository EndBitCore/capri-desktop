'use strict';

// Feeds the overlay with the position of the other windows (Windows only), so Capri can
// sit on them. A small PowerShell helper does the Win32 calls; we turn its physical pixels
const path = require('node:path');
const readline = require('node:readline');
const { spawn } = require('node:child_process');
const { screen } = require('electron');
const { windowProjector } = require('./window-geometry');

// in the installed app it sits next to the app archive (asarUnpack), where PowerShell can read it
const SCRIPT = path.join(__dirname, 'windows.ps1').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

function startWindowWatch({ overlay, onUpdate }) {
  if (process.platform !== 'win32') return { stop() {}, refresh() {} };

  let child = null;
  let stopped = false;
  let restarts = 0;
  let last = null; // the helper's last snapshot: it only speaks when something changes
  let health = null, nextSample = 0;

  const handle = overlay.getNativeWindowHandle();
  const self = handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0));

  const project = windowProjector(rect => screen.screenToDipRect(null, rect));

  // the snapshot as seen from her window, wherever it is now
  const send = (refresh = false) => {
    if (!last || overlay.isDestroyed()) return;
    const bounds = overlay.getBounds();
    const { wins, allWins } = project(last.wins, bounds, refresh);
    onUpdate({
      fg: last.fg, destroyed: last.destroyed || [], taskbar: Boolean(last.taskbar), taskbarCovering: Boolean(last.taskbarCovering),
      game: last.game || null, foregroundApp: last.foregroundApp || null, problem: Boolean(last.problem), usb: Array.isArray(last.usb) ? last.usb : [], plug: last.plug || null,
      wins, allWins,
    });
  };

  const start = () => {
    child = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass',
      '-File', SCRIPT, String(self), String(process.pid),
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (msg.health) {
        health = { gpu: msg.gpu, temp: msg.temp, internet: msg.internet, at: Date.now() };
        return;
      }
      last = msg;
      send();
    });
    child.stdin.on('error', () => {}); // it went away: its exit says so
    child.stderr.on('data', (d) => console.error('[capri] window watch:', String(d).trim()));
    child.on('exit', () => {
      child = null;
      if (!stopped && restarts++ < 3) setTimeout(start, 3000);
    });
  };

  start();
  return {
    stop() {
      stopped = true;
      child?.kill();
    },
    // her window moved (another screen, the taskbar in it or not): the same windows, from there
    refresh: () => send(true),
    health() {
      const now = Date.now();
      if (child?.stdin.writable && now >= nextSample) {
        nextSample = now + 9000;
        child.stdin.write('health\n');
      }
      return health && now-health.at < 24000 ? health : null;
    },
  };
}

module.exports = { startWindowWatch };
