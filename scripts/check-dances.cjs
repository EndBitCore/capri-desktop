'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-dances-'));
app.setPath('userData', temp);
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

async function check(base) {
  const { Capri } = await import(base + 'capri.js');
  const { CEL, loadCel } = await import(base + 'cels.js');
  const frames = Object.keys(CEL).filter(name => CEL[name].folder === 'dances');
  if (frames.length !== 32) throw Error('Missing dance frames');
  for (const name of frames) {
    const image = await loadCel(name);
    if (!image || image.width !== CEL[name].width || image.height !== CEL[name].height) {
      throw Error('Invalid dance frame: ' + name);
    }
  }
  const { FxLayer } = await import(base + 'fx.js');
  const root = document.createElement('div'), canvas = document.createElement('canvas');
  document.body.append(root);
  root.append(canvas);
  const fx = new FxLayer(document.createElement('canvas'));
  fx.resize(innerWidth, innerHeight);
  const pet = new Capri({ root, canvas, image: await loadCel('stand'), fx, voice: { play() {} } });
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const results = [{ decoded: frames.length }];
  const music = { playing: true, app: 'test', title: 'test' };
  pet.setMusic(music);
  if (pet.musicDance) throw Error('Dance started with the setting off');
  pet.setDanceEnabled(true);
  for (const dance of [1, 2, 1, 2]) {
    pet.setMusic({ playing: false });
    pet.trackDance = 3 - dance;
    pet.setMusic({ ...music, title: 'track-' + results.length });
    if (results.length > 1) pet.musicDance.due = performance.now();
    const deadline = performance.now() + 16000;
    const drawings = new Set();
    while (performance.now() < deadline && drawings.size < 2) {
      pet.drawFrame();
      if (pet.dancing && pet.sprite.current?.startsWith(dance === 1 ? 'dance-' : 'strike-')) {
        drawings.add(pet.sprite.current);
      }
      await wait(35);
    }
    if (drawings.size < 2) throw Error('Dance ' + dance + ' did not render: ' +
      JSON.stringify({ drawings: [...drawings], mode: pet.mode, stance: pet.stance,
        busy: pet.busy, active: !!pet.musicDance?.active, request: !!pet.musicDance?.request }));
    results.push({ dance, drawings: [...drawings] });
  }
  const track = { ...music, title: 'track-4' };
  const limit = pet.musicDance.active.limit;
  pet.setDanceEnabled(false);
  if (pet.dancing || pet.musicDance || pet.sprite.textureLimit !== limit) throw Error('Dance did not stop');
  pet.setDanceEnabled(true);
  await wait(2500);
  if (!pet.dancing) throw Error('Dance did not restart on the same track');
  pet.setMusic({ playing: false });
  if (pet.dancing || pet.musicDance) throw Error('Dance continued after pause');
  pet.setMusic(track);
  await wait(2500);
  if (!pet.dancing) throw Error('Dance did not resume after pause');
  pet.setMusic({ playing: false });
  results.push({ resumed: true });
  return results;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  const html = path.join(temp, 'check.html');
  fs.writeFileSync(html, '<!doctype html><html><body></body></html>');
  await win.loadFile(html);
  const base = pathToFileURL(path.resolve(__dirname, '../src/renderer/js') + path.sep).href;
  const results = await win.webContents.executeJavaScript('(' + check.toString() + ')(' + JSON.stringify(base) + ')');
  console.log('Verified rendered dances', JSON.stringify(results));
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
