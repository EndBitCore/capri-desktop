'use strict';
// Isolated Electron/WebGL renderer smoke test. Pass an output JSON path as argv[2].
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-performance-'));
app.setPath('userData', temp);
const output = process.argv[2] || path.join(temp, 'performance.json');
const samples = [];

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 800, height: 600, show: false,
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });
  const renderer = path.resolve(__dirname, '../src/renderer');
  const base = pathToFileURL(renderer + path.sep).href;
  const html = fs.readFileSync(path.join(renderer, 'index.html'), 'utf8')
    .replace('<head>', '<head><base href="' + base + '">')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const file = path.join(temp, 'overlay.html');
  fs.writeFileSync(file, html);
  await win.loadFile(file);
  const moduleBase = pathToFileURL(path.join(renderer, 'js') + path.sep).href;
  const render = async base => {
    const { Capri } = await import(base + 'capri.js');
    const { loadCel } = await import(base + 'cels.js');
    const errors = [];
    window.addEventListener('error', event => errors.push(event.message));
    const effects = new Proxy({}, {get: () => () => {}});
    const capri = new Capri({root:document.querySelector('#capri'), canvas:document.querySelector('#sprite'),
      image:await loadCel('stand'), fx:effects, voice:effects});
    capri.p.alpha = 1;
    const runs = [];
    let frames = 0;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const seen = new Set();
    capri.onDrawn = () => { frames++; seen.add(capri.sprite.current); };
    capri.setDanceEnabled(true);
    for (const dance of [1, 1, 2, 2]) {
      seen.clear();
      capri.trackDance = 3 - dance;
      capri.setMusic({ playing: true, app: 'fixture', title: 'dance-' + dance });
      capri.musicDance.due = performance.now();
      await wait(2300);
      runs.push({dance, cels:[...seen]});
      capri.setMusic({ playing: false });
      await wait(500);
    }
    const music = {playing:true, app:'fixture', title:'A'};
    capri.setMusic(music);
    capri.setMusic({playing:false});
    seen.clear();
    capri.setMusic(music);
    await wait(3000);
    const resumed = capri.dancing;
    capri.setMusic({playing:false});
    await wait(300);
    const stopped = !capri.dancing;
    const checks = {};
    const {sprite} = capri;
    for (const cel of ['dance-01', 'strike-2', 'strike-19']) {
      await sprite.prepare(cel);
      sprite.draw({...capri.p, cel, alpha:1, head:0, hair:0, seed:0, sparkle:0, glitch:0,
        bend:0, split:0, silAmount:0, danceHop:0});
      const gl = sprite.gl;
      const pixels = new Uint8Array(sprite.canvas.width * sprite.canvas.height * 4);
      gl.readPixels(0,0,sprite.canvas.width,sprite.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      checks[cel] = pixels.reduce((hash, value) => Math.imul(hash ^ value, 16777619), 2166136261);
      if (gl.getError() !== gl.NO_ERROR) errors.push('WebGL ' + cel);
    }
    return {frames,runs,errors,resumed,stopped,checks};
  };
  const start = Date.now();
  function sample() {
    const metrics = app.getAppMetrics();
    samples.push({
      elapsedMs: Date.now() - start,
      memoryKiB: metrics.reduce((sum, item) => sum + item.memory.workingSetSize, 0),
      cpuPercent: metrics.reduce((sum, item) => sum + item.cpu.percentCPUUsage, 0),
      processes: metrics.length,
    });
  }
  sample();
  const timer = setInterval(sample, 500);
  let result;
  try {
    result = await win.webContents.executeJavaScript('(' + render.toString() + ')(' + JSON.stringify(moduleBase) + ')');
  } finally {
    clearInterval(timer);
  }
  sample();
  fs.writeFileSync(output, JSON.stringify({
    scenario: 'Capri overlay markup and live WebGL sprite, isolated renderer',
    elapsedMs: Date.now() - start, ...result,
    peakWorkingSetKiB: Math.max(...samples.map(s => s.memoryKiB)), samples,
  }, null, 2));
  win.destroy();
  const passed = result.resumed && result.stopped && !result.errors.length &&
    result.runs.every(run => run.cels.filter(name => name?.startsWith(run.dance === 1 ? 'dance-' : 'strike-')).length >= 3);
  app.exit(passed ? 0 : 1);
}).catch(error => {
  fs.writeFileSync(output + '.error.txt', String(error.stack || error));
  app.exit(1);
});
setTimeout(() => app.exit(2), 45000).unref();
