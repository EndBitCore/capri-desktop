'use strict';
// Her as your PC technician: what she can look at and fix, and her tools for it
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => '/tmp' }, shell: {}, clipboard: {}, nativeImage: {}, screen: {} };
  return load.call(this, req, ...rest);
};
const doctor = require('../src/main/doctor');
const pc = require('../src/main/pctools');
Module._load = load;

const tool = (name) => pc.TOOLS.find((t) => t.function.name === name).function;

test('her tools: diagnose_pc for every area, fix_pc for every fix, run_command as administrator', () => {
  assert.deepEqual(tool('fix_pc').parameters.properties.action.enum, Object.keys(doctor.FIXES));
  for (const area of tool('diagnose_pc').parameters.properties.area.enum) assert.ok(area in doctor.DIAG, area);
  assert.ok('admin' in tool('run_command').parameters.properties);
  assert.ok('timeout_minutes' in tool('run_command').parameters.properties);
});

test('every script she runs is whole: brackets and quotes paired, nothing left unfilled', () => {
  const scripts = [...Object.values(doctor.DIAG).filter(Boolean), ...Object.values(doctor.FIXES).map((f) => (typeof f.script === 'function' ? f.script('Spooler') : f.script))];
  for (const s of scripts) {
    for (const [o, c] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.equal(s.split(o).length, s.split(c).length, `${o}${c} in: ${s.slice(0, 80)}`);
    assert.equal((s.match(/"/g) || []).length % 2, 0, `quotes in: ${s.slice(0, 80)}`);
    assert.ok(!/undefined|\$\{/.test(s), s.slice(0, 80));
  }
});

test('a service name she was given can\'t break out of its quotes', async () => {
  const s = doctor.FIXES.restart_service.script("x'; Remove-Item C:\\ -Recurse; '");
  assert.ok(s.includes("'x''; Remove-Item C:\\ -Recurse; '''"));
  if (process.platform !== 'win32') assert.equal((await doctor.fix('restart_service', { service: 'Spooler' })).ok, false);
  assert.match((await doctor.fix('restart_service', { service: 'bad name!' })).error || '', /which service|only on Windows/);
});

test('which fixes need administrator rights', () => {
  for (const k of ['reset_network', 'sfc', 'dism', 'restart_audio', 'clear_print_queue', 'check_disk']) assert.ok(doctor.FIXES[k].admin, k);
  for (const k of ['flush_dns', 'restart_explorer', 'clear_temp']) assert.ok(!doctor.FIXES[k].admin, k);
});
