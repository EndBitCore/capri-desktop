'use strict';
// Programs in and out: the names people say, and the installed program they mean
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => '/tmp' }, shell: {}, clipboard: {}, nativeImage: {}, screen: {} };
  return load.call(this, req, ...rest);
};
const sw = require('../src/main/software');
const pc = require('../src/main/pctools');
Module._load = load;

test('the programs people name, in Russian too', () => {
  assert.equal(sw.known('edge')?.id, 'Microsoft.Edge');
  assert.equal(sw.known('браузер эдж')?.id, 'Microsoft.Edge');
  assert.equal(sw.known('дискорд')?.id, 'Discord.Discord');
  assert.equal(sw.known('программу стим')?.id, 'Valve.Steam');
  assert.equal(sw.known('гугл хром')?.id, 'Google.Chrome');
  assert.equal(sw.known('телегу')?.id, undefined); // not every word form: winget's search takes the rest
  assert.equal(sw.cleanName('программу OBS пожалуйста'), 'obs');
});

test('the installed program she means, not its updater', () => {
  const list = [
    { name: 'Discord', kind: 'program' }, { name: 'Steam', kind: 'program' }, { name: 'Google Chrome', kind: 'program' },
    { name: 'Google Update Helper', kind: 'program' }, { name: 'Microsoft Edge WebView2 Runtime', kind: 'program' }, { name: 'Microsoft Edge', kind: 'program' },
  ];
  assert.equal(sw.pick(list, 'дискорд')?.name, 'Discord');
  assert.equal(sw.pick(list, 'chrome')?.name, 'Google Chrome');
  assert.equal(sw.pick(list, 'edge')?.name, 'Microsoft Edge');
  assert.equal(sw.pick(list, 'photoshop'), null);
});

test('install and uninstall are among her tools', () => {
  for (const n of ['install_app', 'uninstall_app', 'open_installed_apps']) assert.ok(pc.TOOLS.some((t) => t.function.name === n), n);
});

test('registered uninstaller preserves quoted executable and arguments without cmd', () => {
  const command = sw.uninstallLaunch('"C:\\Users\\Example User\\Chromium\\Installer\\setup.exe" --uninstall');
  assert(command.includes("-FilePath 'C:\\Users\\Example User\\Chromium\\Installer\\setup.exe'"));
  assert(command.includes("-ArgumentList '--uninstall'"));
  assert(!command.includes('cmd.exe'));
  assert(sw.uninstallLaunch('MsiExec.exe /X{123}').includes("-FilePath 'MsiExec.exe'"));
});

test('uninstaller launcher actually starts an executable with a spaced path', {skip:process.platform!=='win32'}, () => {
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri launch '));
  const exe=path.join(dir,'safe process.exe');
  try {
    fs.copyFileSync(process.execPath,exe);
    const script=sw.uninstallLaunch('"' + exe + '" --version')+'; exit $global:CapriCode';
    execFileSync('powershell.exe',['-NoProfile','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:15000});
  } finally {fs.rmSync(exe,{force:true});fs.rmdirSync(dir);}
});
