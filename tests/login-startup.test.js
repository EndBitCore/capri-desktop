'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLoginStartup } = require('../src/main/login-startup');

const root = 'C:\\Work Space\\Capri';
const executable = root + '\\node_modules\\electron\\dist\\Capri.exe';
const runtime = { platform: 'win32', defaultApp: true, executable, root };

test('renamed Electron receives the source path, even when it reports being packaged', () => {
  const writes = [];
  const startup = createLoginStartup({
    isPackaged: true,
    setLoginItemSettings: options => writes.push(options),
    getLoginItemSettings: () => ({ launchItems: [
      { name: 'capri.desktop', path: executable, args: [root], scope: 'user', enabled: true },
    ] }),
  }, runtime);
  startup.set(true);
  assert.deepEqual(writes, [{ name: 'capri.desktop', path: executable, args: [`"${root}"`], openAtLogin: true }]);
  assert.equal(startup.enabled(), true);
});

test('repair rewrites only the broken Capri entry and preserves its enabled state', () => {
  const writes = [];
  const item = { name: 'capri.desktop', path: executable, args: [], scope: 'user', enabled: false };
  const startup = createLoginStartup({
    isPackaged: true,
    setLoginItemSettings: options => writes.push(options),
    getLoginItemSettings: () => ({ launchItems: [item] }),
  }, runtime);
  startup.repair();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].enabled, false);
  item.args = [root];
  startup.repair();
  item.args = [];
  item.path = 'C:\\Other\\Capri.exe';
  startup.repair();
  assert.equal(writes.length, 1);
});

test('installed Capri registers its executable without a source-project argument', () => {
  let written;
  const startup = createLoginStartup({
    isPackaged: true,
    setLoginItemSettings: options => { written = options; },
  }, { ...runtime, defaultApp: false });
  startup.set(true);
  startup.repair();
  assert.deepEqual(written, { openAtLogin: true });
});
