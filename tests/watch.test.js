'use strict';
// Her eye on Downloads and the Desktop: a finished download, files deleted; a download in progress, a rename and her
// own work are not news
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const watch = require('../src/main/watch');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { for (let t = 0; t < ms && !fn(); t += 100) await wait(100); };

test('what changed: renames aren\'t news, partial downloads aren\'t files', () => {
  assert.deepEqual(watch.diff(new Set(['a.txt']), new Set(['b.txt'])), { added: [], removed: [] });
  assert.deepEqual(watch.diff(new Set(['a.txt']), new Set(['a.txt', 'b.pdf'])), { added: ['b.pdf'], removed: [] });
  assert.deepEqual(watch.diff(new Set(['a.txt', 'b.pdf']), new Set([])), { added: [], removed: ['a.txt', 'b.pdf'] });
  for (const n of ['setup.exe.crdownload', 'film.mkv.part', '~$отчёт.docx', 'desktop.ini']) assert.ok(watch.PARTIAL.test(n), n);
  assert.ok(!watch.PARTIAL.test('setup.exe'));
  assert.equal(watch.kindOf('Setup.EXE'), 'program');
  assert.match(watch.describe({ type: 'new', where: 'downloads', files: [{ name: 'setup.exe', kind: 'program', size: '5 MB' }], count: 1 }), /download just finished.*setup\.exe.*program/);
});

test('a download finishing, then files deleted, each said once; her own work is quiet', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-dl-'));
  fs.writeFileSync(path.join(dir, 'old1.txt'), 'x');
  fs.writeFileSync(path.join(dir, 'old2.txt'), 'x');
  const events = [];
  watch.start({ downloads: dir }, (ev) => events.push(ev));
  try {
    // a download in progress, then renamed to its final name when done
    fs.writeFileSync(path.join(dir, 'game.zip.crdownload'), Buffer.alloc(1000));
    await wait(300);
    fs.renameSync(path.join(dir, 'game.zip.crdownload'), path.join(dir, 'game.zip'));
    await until(() => events.length >= 1);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'new');
    assert.deepEqual(events[0].files.map((f) => [f.name, f.kind]), [['game.zip', 'archive']]);
    assert.ok(fs.existsSync(events[0].files[0].path));
    // two deleted: one line about both (after the pause between her lines)
    fs.rmSync(path.join(dir, 'old1.txt'));
    fs.rmSync(path.join(dir, 'old2.txt'));
    await until(() => events.length >= 2, 20000);
    assert.equal(events[1].type, 'gone');
    assert.equal(events[1].count, 2);
    // her own doing: nothing said
    watch.quiet(30000);
    fs.writeFileSync(path.join(dir, 'made-by-capri.docx'), 'x');
    await wait(5000);
    assert.equal(events.length, 2);
  } finally {
    watch.stop();
  }
});
