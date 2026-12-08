'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile, spawnSync } = require('node:child_process');
const { promisify } = require('node:util');
const converter = require('../src/main/wheel-convert');
const { ffmpegPath } = require('../src/main/inspect');

test('image conversions preserve sources, choose fresh names, and report failures', async (t) => {
  const ffmpeg = ffmpegPath();
  if (spawnSync(ffmpeg, ['-version'], { windowsHide: true }).status !== 0) return t.skip('ffmpeg is unavailable');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'capri-wheel-convert-'));
  try {
    const source = path.join(root, 'sample.png');
    await promisify(execFile)(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=16x12', '-frames:v', '1', source], { windowsHide: true });
    const original = await fs.readFile(source);
    const png = await converter.convert([source], 'png', root);
    assert.deepEqual(png.failed, []);
    assert.equal(path.basename(png.written[0]), 'sample (1).png');
    assert.deepEqual(await fs.readFile(source), original);

    const pdf = await converter.convert([source], 'pdf', root);
    assert.deepEqual(pdf.failed, []);
    assert.match((await fs.readFile(pdf.written[0])).toString('latin1', 0, 8), /^%PDF-1\./);

    const mixed = await converter.convert([source, path.join(root, 'missing.png')], 'webp', root);
    assert.equal(mixed.written.length, 1);
    assert.equal(mixed.failed.length, 1);
    assert.equal(mixed.failed[0].file, path.join(root, 'missing.png'));
    assert.equal((await fs.readFile(mixed.written[0])).toString('ascii', 8, 12), 'WEBP');
    const jpg = await converter.convert([source], 'jpg', root);
    assert.deepEqual(jpg.failed, []);
    assert.equal((await fs.readFile(jpg.written[0])).readUInt16BE(0), 0xffd8);
    const avif = await converter.convert([source], 'avif', root);
    assert.deepEqual(avif.failed, []);
    assert.equal((await fs.readFile(avif.written[0])).toString('ascii', 8, 12), 'avif');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('ZIP creation refuses to overwrite an existing destination', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'capri-wheel-zip-'));
  try {
    const source = path.join(root, 'source.txt');
    const zip = path.join(root, 'result.zip');
    await fs.writeFile(source, 'original');
    assert.deepEqual(await converter.convert([source], 'zip', zip), { written: [zip], failed: [] });
    const before = await fs.readFile(zip);
    assert.equal(before.toString('ascii', 0, 2), 'PK');
    await fs.writeFile(source, 'new contents');
    await assert.rejects(converter.convert([source], 'zip', zip), { code: 'EEXIST' });
    assert.deepEqual(await fs.readFile(zip), before);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('converter publishes the six allowed output formats and image picker types', () => {
  assert.deepEqual(converter.FORMATS, ['png', 'webp', 'jpg', 'avif', 'pdf', 'zip']);
  assert(converter.IMAGE_EXTENSIONS.includes('avif'));
  assert.equal(converter.IMAGE_EXTENSIONS.includes('pdf'), false);
});
