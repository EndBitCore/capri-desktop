'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const convert = require('../src/main/convert');
const filee = require('../src/main/filee-bridge');

test('wheel tools resize a copy and bundle files without altering the originals', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-wheel-'));
  try {
    const source = path.join(dir, 'sample.png');
    const binary = path.join(__dirname, '..', 'vendor', 'filee', 'bin', 'ffmpeg.exe');
    assert.ok(fs.existsSync(binary), 'FFmpeg must be bundled with Capri');
    const made = spawnSync(binary, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x32', '-frames:v', '1', '-y', source], { windowsHide: true });
    assert.equal(made.status, 0, String(made.stderr));
    const before = fs.readFileSync(source);
    const resized = await convert.runAction([source], 'image-half');
    assert.equal(resized.ok, true, JSON.stringify(resized.errors));
    assert.equal(fs.readFileSync(resized.outs[0]).readUInt32BE(16), 32);
    assert.equal(fs.readFileSync(resized.outs[0]).readUInt32BE(20), 16);
    const cropped = await convert.cropFile(source, { x: 0.25, y: 0, width: 0.5, height: 1 }, { width: 64, height: 32 });
    assert.equal(fs.readFileSync(cropped).readUInt32BE(16), 32);
    assert.deepEqual(fs.readFileSync(source), before);
    if (process.platform === 'win32') {
      const zip = await convert.runAction([source, resized.outs[0]], 'zip');
      assert.equal(zip.ok, true, JSON.stringify(zip.errors));
      assert.equal(fs.readFileSync(zip.outs[0]).subarray(0, 2).toString(), 'PK');
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('bundled conversion engine exposes rotate, background removal and folder ISO', async () => {
  assert.ok(filee.executable()?.includes(path.join('vendor', 'filee')), 'the engine must be inside Capri');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-filee-wheel-'));
  try {
    const folder = path.join(dir, 'bundle');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'a.txt'), 'hello');
    assert.ok((await filee.targetsFor({ paths: [folder] })).includes('iso'));
    assert.ok(filee.toolsFor({ paths: [folder] }).some((a) => a.id === 'filee:to-iso'));
    assert.ok(filee.toolsFor({ mimes: ['image/png'] }).some((a) => a.id === 'filee:remove-background'));
    const iso = await filee.run([folder], { preset: 'to-iso' });
    assert.equal(iso.ok, true, JSON.stringify(iso.errors));
    assert.ok(fs.statSync(iso.outs[0]).size > 0);
    const image = path.join(dir, 'rotate.png');
    const binary = path.join(__dirname, '..', 'vendor', 'filee', 'bin', 'ffmpeg.exe');
    assert.ok(fs.existsSync(binary));
    const made = spawnSync(binary, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x32', '-frames:v', '1', '-y', image], { windowsHide: true });
    assert.equal(made.status, 0, String(made.stderr));
    const rotated = await filee.run([image], { preset: 'rotate-left' });
    assert.equal(rotated.ok, true, JSON.stringify(rotated.errors));
    assert.equal(fs.readFileSync(rotated.outs[0]).readUInt32BE(16), 32);
    assert.equal(fs.readFileSync(rotated.outs[0]).readUInt32BE(20), 64);
    const background = await filee.run([image], { preset: 'remove-background' });
    assert.equal(background.ok, true, JSON.stringify(background.errors));
    assert.ok(fs.existsSync(background.outs[0]));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
