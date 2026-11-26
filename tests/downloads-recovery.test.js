'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const file = path.resolve(__dirname, '../src/main/downloads.js');
const nativeRequire = createRequire(file);
function setup(t, fetch) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-download-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8') + '\nmodule.exports.fetchFile = fetchFile;', {
    module, require: id => id === './network-fetch' ? fetch : id === './sibling' ? { root: () => root } : nativeRequire(id),
    process, AbortController, setTimeout, clearTimeout, console,
  }, { filename: file });
  const body = Buffer.from('verified model');
  const spec = { url: 'https://primary.test/file', mirrors: ['https://backup.test/file'], size: body.length, sha: crypto.createHash('sha256').update(body).digest('hex'), to: 'model' };
  return { api: module.exports, root, body, spec, dest: path.join(root, 'model') };
}
test('failed primary falls back and saves only verified bytes', async t => {
  const urls = [];
  const s = setup(t, async url => { urls.push(url); if (urls.length === 1) throw Error('network unavailable'); return new Response(s.body); });
  let progress = 0;
  await s.api.fetchFile(s.spec, s.dest, new AbortController().signal, n => progress += n);
  assert.equal(urls.length, 2);
  assert.deepEqual(fs.readFileSync(s.dest), s.body);
  assert.equal(progress, s.body.length);
});
test('checksum failure never installs corrupt bytes', async t => {
  const s = setup(t, async () => new Response('corrupt'));
  await assert.rejects(s.api.fetchFile(s.spec, s.dest, new AbortController().signal, () => {}), /Контрольная сумма/);
  assert.equal(fs.existsSync(s.dest), false);
  assert.equal(fs.existsSync(s.dest + '.part'), false);
});
test('wrong resume range is rejected and backup starts cleanly', async t => {
  let calls = 0;
  const s = setup(t, async () => ++calls === 1 ? new Response('bad', { status: 206, headers: { 'content-range': 'bytes 0-2/14' } }) : new Response(s.body));
  fs.writeFileSync(s.dest + '.part', s.body.subarray(0, 3));
  await s.api.fetchFile(s.spec, s.dest, new AbortController().signal, () => {});
  assert.equal(calls, 2);
  assert.deepEqual(fs.readFileSync(s.dest), s.body);
});
test('cancellation never tries a backup', async t => {
  let calls = 0;
  const abort = new AbortController();
  const s = setup(t, async () => { calls++; abort.abort(); throw Error('cancelled'); });
  await assert.rejects(s.api.fetchFile(s.spec, s.dest, abort.signal, () => {}));
  assert.equal(calls, 1);
});
test('installation cannot report done when readiness check fails', async t => {
  const s = setup(t, async () => new Response(s.body));
  s.api.ITEMS.push({ id: 'test-component', files: [s.spec], check: () => false });
  const phases = [];
  s.api.onProgress(p => phases.push(p.phase));
  await assert.rejects(s.api.install('test-component'), /не найдены необходимые файлы/);
  assert.equal(phases.includes('done'), false);
  assert.equal(s.api.busy(), null);
});
