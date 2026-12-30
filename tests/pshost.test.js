'use strict';
// Her PowerShell that stays open (apps.js): scripts one after the other, two at a time at most, a stuck one killed
// and replaced. A small fake PowerShell speaks the same line protocol.
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const fake = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'capri-ps-')), 'fake.js');
fs.writeFileSync(fake, `
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const [id, , b64] = line.split(' ');
  const src = Buffer.from(b64, 'base64').toString('utf8');
  if (src === 'HANG') return; // stuck
  if (src === 'BYE') process.exit(0);
  const fail = src.startsWith('FAIL');
  const out = /^(?:FAIL )?EMPTY$/.test(src) ? '' : Buffer.from('ran:' + src + ':' + process.pid, 'utf8').toString('base64');
  setTimeout(() => process.stdout.write('noise\\n@@capri ' + id + ' ' + (fail ? 0 : 1) + ' ' + out + '\\n'), src === 'SLOW' ? 150 : 5);
});`);
const realSpawn = cp.spawn;
let spawned = 0;
let failAtStartup = false;
cp.spawn = (cmd, args, opts) => {
  spawned++;
  assert.equal(opts.windowsHide, true);
  return realSpawn(process.execPath, failAtStartup ? ['-e', 'process.exit(1)'] : [fake], opts);
};
Object.defineProperty(process, 'platform', { value: 'win32' });
const apps = require('../src/main/apps');

test('scripts run in a PowerShell that stays open', async () => {
  const a = await apps.powershell('one');
  const b = await apps.powershell('two');
  assert.match(a, /^ran:one:/);
  assert.equal(a.split(':')[2], b.split(':')[2], 'the same process both times');
  assert.equal(spawned, 1);
});

test('two at a time, the rest wait their turn', async () => {
  const outs = await Promise.all(['SLOW', 'a', 'b', 'c'].map((s) => apps.powershell(s)));
  assert.deepEqual(outs.map((o) => o.split(':')[1]), ['SLOW', 'a', 'b', 'c']);
  assert.ok(spawned <= 2);
});

test('commands with no stdout complete instead of timing out after already performing the action', async () => {
  assert.equal(await apps.powershell('EMPTY', 1000), '');
  await assert.rejects(apps.powershell('FAIL EMPTY', 1000), error => error.message === 'PowerShell error');
  assert.match(await apps.powershell('after-empty'), /^ran:after-empty:/);
});

test('an error rejects; a stuck script is killed and the next one still runs', async () => {
  await assert.rejects(apps.powershell('FAIL x'), /ran:FAIL x/);
  await assert.rejects(apps.powershell('HANG', 200), /timed out/);
  assert.match(await apps.powershell('after'), /^ran:after:/);
  await assert.rejects(apps.powershell('BYE'), /ended/);
  assert.match(await apps.powershell('again'), /^ran:again:/);
  apps.stopPowershell();
});

test('only the spare idle host exits and concurrent jobs can start another', async t => {
  delete require.cache[require.resolve('../src/main/apps')];
  const isolated = require('../src/main/apps');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const [first, spare] = await Promise.all([isolated.powershell('one'), isolated.powershell('two')]);
    const pid = output => output.split(':')[2];
    assert.notEqual(pid(first), pid(spare));
    t.mock.timers.tick(5 * 60_000);
    const [warm, next] = await Promise.all([isolated.powershell('three'), isolated.powershell('four')]);
    assert.equal(pid(warm), pid(first));
    assert.notEqual(pid(next), pid(spare));
    t.mock.timers.tick(5 * 60_000 - 1);
    const active = Promise.all([isolated.powershell('five'), isolated.powershell('six')]);
    t.mock.timers.tick(1);
    assert.deepEqual((await active).map(pid), [pid(warm), pid(next)]);
  } finally {
    isolated.stopPowershell();
  }
});

test('a broken PowerShell startup cannot launch a process per queued command', async () => {
  delete require.cache[require.resolve('../src/main/apps')];
  const isolated = require('../src/main/apps');
  const before = spawned;
  failAtStartup = true;
  try {
    const jobs = Array.from({ length: 30 }, () => isolated.powershell('test'));
    const results = await Promise.allSettled(jobs);
    assert.ok(results.every(result => result.status === 'rejected'));
    assert.ok(spawned - before <= 3);
    await assert.rejects(isolated.powershell('during cooldown'), /unavailable/);
    assert.ok(spawned - before <= 3);
  } finally {
    isolated.stopPowershell();
    failAtStartup = false;
  }
});

test('every bit of Windows code is compiled once: each Add-Type checks first (the PowerShell stays open)', () => {
  const dir = path.join(__dirname, '..', 'src', 'main');
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/Add-Type -Namespace Capri -Name (\w+)/g)) {
      const before = src.slice(Math.max(0, m.index - 60), m.index);
      assert.match(before, new RegExp(`Capri\\.${m[1]}\\\\?'\\s*-as \\[type\\]\\)\\)\\s*\\{\\s*$`), `${f}: Capri.${m[1]} is compiled every time`);
    }
    assert.ok(!/Add-Type -TypeDefinition/.test(src) || /-as \[type\]\)\) \{\s*Add-Type -TypeDefinition/.test(src), `${f}: a TypeDefinition compiled every time`);
  }
});
