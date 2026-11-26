'use strict';
// The local network: only real addresses and names reach PowerShell, its scripts are whole
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('../src/main/network');

test('which hosts she accepts', () => {
  for (const h of ['192.168.1.1', 'DESKTOP-ABC', 'nas.local', 'принтер']) assert.ok(net.HOST.test(h), h);
  for (const h of ["x'; Remove-Item C:\\", 'a b', '$(calc)', '', '\\\\pc\\share']) assert.ok(!net.HOST.test(h), h);
});

test('the scripts are whole', () => {
  for (const s of [net.DEVICES, net.DEVICE('192.168.1.5')]) {
    for (const [o, c] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.equal(s.split(o).length, s.split(c).length, `${o}${c}`);
    assert.equal((s.match(/"/g) || []).length % 2, 0);
    assert.ok(!/undefined|\$\{/.test(s));
  }
});

test('not on Windows: says so, does nothing', async () => {
  if (process.platform === 'win32') return;
  assert.deepEqual(await net.act({ action: 'devices' }), { ok: false, error: 'only on Windows' });
});
