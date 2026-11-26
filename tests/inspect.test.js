'use strict';
// inspect_file: a video's frames from all along it in one picture for her eyes, its sound to her ears; any picture
// format; what's inside an archive. Needs ffmpeg (ffmpeg-static, or one on the PATH): skipped without it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ins = require('../src/main/inspect');

let ff = null;
try { execFileSync(ins.ffmpegPath(), ['-version'], { stdio: 'ignore' }); ff = ins.ffmpegPath(); } catch { /* none */ }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-insp-'));

test('a video: one picture of frames from start to end, and what is said, a chunk at a time', { skip: !ff && 'no ffmpeg' }, async () => {
  const video = path.join(dir, 'clip.mp4');
  execFileSync(ff, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=12:size=320x180:rate=10', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12', '-shortest', '-c:a', 'aac', video]);
  const asked = [];
  const heard = [];
  const r = await ins.inspect(video, {
    see: async (img, prompt) => { asked.push(prompt); return { ok: true, text: 'colour bars counting up' }; },
    hear: async (pcm) => { heard.push(pcm.length); return 'beep'; },
  });
  assert.equal(r.kind, 'video');
  assert.equal(r.duration, '0:12');
  assert.equal(r.seen, 'colour bars counting up');
  assert.match(asked[0], /6 frames from a 0:12 video/);
  assert.match(r.said, /\[0:00\] beep/);
  assert.ok(Math.abs(heard[0] - 12 * 16000) < 2000);
});

test('a picture her eyes can\'t open as is (webp) goes through ffmpeg', { skip: !ff && 'no ffmpeg' }, async () => {
  const pic = path.join(dir, 'a.webp');
  execFileSync(ff, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x200', '-frames:v', '1', pic]);
  const r = await ins.inspect(pic, { see: async (img) => ({ ok: Buffer.from(img, 'base64')[0] === 0xff, text: 'a test card' }) });
  assert.equal(r.seen, 'a test card');
});

test('no ears: said so, not made up', { skip: !ff && 'no ffmpeg' }, async () => {
  const song = path.join(dir, 'a.mp3');
  execFileSync(ff, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=3', song]);
  const r = await ins.inspect(song, {});
  assert.equal(r.kind, 'audio');
  assert.match(r.note, /not heard/);
  assert.equal(r.said, undefined);
});

test('a folder and a text file', async () => {
  fs.writeFileSync(path.join(dir, 'note.txt'), 'buy milk');
  const f = await ins.inspect(dir, {});
  assert.equal(f.kind, 'folder');
  assert.ok(f.inside.includes('note.txt'));
  const t = await ins.inspect(path.join(dir, 'note.txt'), { readText: (p) => fs.readFileSync(p, 'utf8') });
  assert.equal(t.text, 'buy milk');
});
