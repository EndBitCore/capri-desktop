'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdates } = require('../src/main/app-updates');
const path = require('node:path');
const resourcesPath = path.resolve('test-runtime/resources');
const packagedApp = {
  isPackaged: true, getVersion: () => '1.0.0',
  getAppPath: () => path.join(resourcesPath, 'app.asar'),
};
const packagedRuntime = { resourcesPath, defaultApp: false, portable: '', existsSync: () => true };

test('development builds never contact the updater', async () => {
  const u = new EventEmitter();
  const updates = createUpdates({ isPackaged: false, getVersion: () => '1.0.0' }, u);
  assert.equal((await updates.run('check')).phase, 'unsupported');
});

test('download, then install only on request', async () => {
  const u = new EventEmitter();
  let installs = 0, downloads = 0;
  u.checkForUpdates = async () => ({ isUpdateAvailable: true, updateInfo: { version: '2.0.0' } });
  u.downloadUpdate = async () => { downloads++; u.emit('download-progress', { percent: 50 }); };
  u.quitAndInstall = () => installs++;
  const updates = createUpdates(packagedApp, u, packagedRuntime);
  assert.equal((await updates.run('check')).phase, 'ready');
  assert.equal(downloads, 1);
  assert.equal(installs, 0);
  assert.equal((await updates.run('check')).phase, 'ready');
  await updates.run('install');
  assert.equal(installs, 1);
});

test('network failures are reported', async () => {
  const u = new EventEmitter();
  u.checkForUpdates = async () => { throw Error('offline'); };
  const updates = createUpdates(packagedApp, u, packagedRuntime);
  assert.deepEqual(await updates.run('check'), { phase: 'error', version: '1.0.0', error: 'offline' });
});

test('renamed Electron in a source checkout never reads update configuration', async () => {
  const u = new EventEmitter();
  u.checkForUpdates = () => { throw Error('Must not contact the updater'); };
  const updates = createUpdates({
    ...packagedApp, getAppPath: () => path.resolve('.'),
  }, u, { ...packagedRuntime, existsSync: () => { throw Error('Must not read update configuration'); } });
  assert.equal(updates.status().reason, 'source');
  assert.equal((await updates.run('check')).phase, 'unsupported');
  assert.equal(u.listenerCount('error'), 0);
});

test('packaged build missing update configuration reports a useful status', async () => {
  const updates = createUpdates(packagedApp, new EventEmitter(), {
    ...packagedRuntime, existsSync: () => false,
  });
  assert.equal(updates.status().reason, 'configuration');
  assert.equal((await updates.run('check')).phase, 'unsupported');
});
