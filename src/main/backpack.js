'use strict';
const { app, BrowserWindow, ipcMain, clipboard, ClipboardItem, nativeImage, shell } = require('electron');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const store = require('./backpack-store').createBackpackStore(() => path.join(require('./sibling').root(), 'memory', 'backpack'));
function dragBoltIcon() {
  const size = 64, pixels = Buffer.alloc(size * size * 4);
  const paint = (points, color) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i], b = points[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) { const at = (y * size + x) * 4; pixels[at] = color[2]; pixels[at + 1] = color[1]; pixels[at + 2] = color[0]; pixels[at + 3] = 255; }
    }
  };
  paint([[39,2],[11,35],[27,35],[20,62],[55,22],[36,22]], [104,41,198]);
  paint([[36,1],[12,33],[28,33],[23,57],[51,23],[34,23]], [255,25,112]);
  paint([[33,9],[24,28],[35,28],[26,44],[40,26],[31,26]], [21,239,118]);
  return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}
let timer, busy = false, last = '';
function changed() {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && /capri:\/\/app\/src\/renderer\/(?:index|mainframe)\.html/.test(window.webContents.getURL())) window.webContents.send('backpack:changed');
  }
}
async function capture(automatic = false) {
  if (busy) { if (automatic) return; throw Error('Запись уже идёт, повторите через секунду.'); }
  busy = true;
  try {
    const text = await clipboard.readText();
    let png = null;
    for (const entry of await clipboard.read()) {
      if (entry.types.includes('image/png')) { png = Buffer.from(await (await entry.getType('image/png')).arrayBuffer()); break; }
    }
    const fileClip = !png && !text.trim() ? await require('./file-clipboard').read() : null;
    const input = fileClip?.files?.length ? { files: fileClip.files } : png ? { png } : { text };
    const signature = createHash('sha256').update(input.png || JSON.stringify(input)).digest('hex');
    if (automatic && signature === last) return;
    if (automatic && !text.trim() && !png && !fileClip?.files?.length) { last = signature; return; }
    store.add(input); last = signature; changed();
    return true;
  } finally { busy = false; }
}
function register() {
  // Earlier builds stored watch:false before there was a working watcher. Preserve an explicit choice.
  const saved = store.load();
  if (saved.watch !== true) store.setWatch(true);
  ipcMain.handle('backpack:add', (_event, input) => {
    try { store.add({ text: input?.text, files: input?.files }); changed(); return { ok: true }; }
    catch (error) { return { ok: false, error: error.message }; }
  });
  const guard = event => {
    const url = event.sender.getURL();
    if (!/capri:\/\/app\/src\/renderer\/(?:index|mainframe)\.html/.test(url)) throw Error('Откройте рюкзак Капри.');
  };
  ipcMain.handle('backpack:state', event => { guard(event); return store.load(); });
  ipcMain.handle('backpack:mediaPreview', async (event, id) => {
    guard(event);
    const item = store.load().items.find(entry => entry.id === id);
    if (!item || item.kind !== 'media') return '';
    const file = store.file(item);
    let source = file;
    if (/\.(mp4|webm|mov|mkv|avi|wmv|flv|m4v)$/i.test(file)) {
      source = `${file}.thumb.jpg`;
      if (!fs.existsSync(source)) {
        const bundled = require('ffmpeg-static');
        const ffmpeg = bundled && fs.existsSync(bundled) ? bundled : 'ffmpeg';
        await new Promise(resolve => execFile(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=320:-1', '-y', source], { timeout: 15000, windowsHide: true }, () => resolve()));
      }
    }
    const image = nativeImage.createFromPath(source);
    return image.isEmpty() ? '' : image.resize({ width: 160, quality: 'good' }).toDataURL();
  });
  ipcMain.handle('backpack:action', async (event, action, input) => {
    guard(event);
    try {
      if (action === 'capture') await capture();
      else if (action === 'watch') { store.setWatch(input); last = ''; changed(); }
      else {
        const item = store.load().items.find(item => item.id === input?.id);
        if (!item) throw Error('Чип не найден.');
        const file = store.file(item);
        if (action === 'delete') { store.remove(item.id); changed(); }
        else if (action === 'move') { store.move(item.id, input.before); changed(); }
        else if (action === 'tags') { store.update(item.id, input.tags); changed(); }
        else if (action === 'take') { const taken = store.withdraw(item.id); changed(); return { ok: true, item: taken }; }
        else if (action === 'copy') {
          if (item.kind === 'text' || item.kind === 'link') await clipboard.writeText(item.text);
          else {
            const image = /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(file) ? nativeImage.createFromPath(file) : null;
            if (image && !image.isEmpty()) await clipboard.write([new ClipboardItem({ 'image/png': new Blob([image.toPNG()], { type: 'image/png' }) })]);
            else await require('./file-clipboard').write([file], false);
          }
        } else if (action === 'open') { const error = await shell.openPath(file); if (error) throw Error(error); }
        else throw Error('Неизвестное действие.');
      }
      return { ok: true };
    } catch (error) { return { ok: false, error: error.message }; }
  });
  ipcMain.on('backpack:drag', (event, id) => {
    guard(event);
    try {
      const item = store.load().items.find(item => item.id === id);
      if (!item) throw Error('Чип не найден.');
      const icon = dragBoltIcon();
      event.sender.startDrag({ file: store.file(item), icon });
    } catch (error) { event.sender.send('backpack:error', error.message); }
  });
  const report = error => {
    for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed() && /capri:\/\/app\/src\/renderer\/(?:index|mainframe)\.html/.test(window.webContents.getURL())) window.webContents.send('backpack:error', error.message);
  };
  timer = setInterval(() => {
    try { if (store.load().watch) capture(true).catch(report); }
    catch (error) { report(error); }
  }, 1500);
  timer.unref();
  app.on('before-quit', () => clearInterval(timer));
}
module.exports = { register };
