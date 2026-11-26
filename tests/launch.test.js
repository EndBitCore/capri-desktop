'use strict';
// Windows' own programs by the names people use ("открой cmd", "блокнот", "диспетчер задач"), found at once
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => '/tmp' }, shell: {}, clipboard: {}, nativeImage: {}, screen: {} };
  return load.call(this, req, ...rest);
};
const launch = require('../src/main/launch');
const pc = require('../src/main/pctools');
Module._load = load;

test('Windows\' own programs, by their everyday names, in any of her languages', () => {
  const id = (s) => launch.systemApp(s)?.id;
  assert.equal(id('cmd'), 'cmd.exe');
  assert.equal(id('открой командную строку'), 'cmd.exe');
  assert.equal(id('PowerShell'), 'powershell.exe');
  assert.equal(id('запусти powershell'), 'powershell.exe');
  assert.equal(id('блокнот'), 'notepad.exe');
  assert.equal(id('калькулятор'), 'calc.exe');
  assert.equal(id('диспетчер задач'), 'taskmgr.exe');
  assert.equal(id('панель управления'), 'control.exe');
  assert.equal(id('терминал'), 'wt.exe');
  assert.equal(id('Spotify'), undefined);
  assert.equal(id('cmd скрипт на рабочем столе'), undefined);
});

test('a command that only starts a shell opens it in its own window (run hidden, it waited for typing)', () => {
  for (const c of ['cmd', 'powershell', 'start cmd', 'Start-Process powershell', 'cmd.exe', 'start "" cmd']) assert.ok(pc.SHELL_ONLY.test(c), c);
  for (const c of ['cmd /c dir', 'powershell -c Get-Date', 'Get-Process', 'echo cmd']) assert.ok(!pc.SHELL_ONLY.test(c), c);
});

test('names as her ears write them: transcribed, spelled out, nicknamed', () => {
  const sys = (s) => launch.systemApp(s)?.id;
  assert.equal(sys('открой цмд'), 'cmd.exe');
  assert.equal(sys('си эм ди'), 'cmd.exe');
  assert.equal(sys('открой пауэр шелл'), 'powershell.exe');
  const items = ['Discord', 'Spotify', 'Google Chrome', 'Steam', 'Telegram Desktop', 'Visual Studio Code', 'OBS Studio'].map((name) => ({ name, kind: 'app', id: name }));
  const m = (s) => launch.match(items, s)?.name;
  assert.equal(m('открой дискорд'), 'Discord');
  assert.equal(m('запусти спотифай'), 'Spotify');
  assert.equal(m('открой хром'), 'Google Chrome');
  assert.equal(m('включи стим'), 'Steam');
  assert.equal(m('открой тг'), 'Telegram Desktop');
  assert.equal(m('открой ви эс код'), 'Visual Studio Code');
  assert.equal(m('открой обс'), 'OBS Studio');
  assert.equal(m('открой калькулятор'), undefined);
});

test('"открой цмд", "настройки", polite words around: Windows\' own, never another app', () => {
  const id = (s) => launch.systemApp(s)?.id;
  assert.equal(id('Капри, открой цмд пожалуйста'), 'cmd.exe');
  assert.equal(id('можешь открыть настройки?'), 'ms-settings:');
  assert.equal(id('открой настройки'), 'ms-settings:');
  assert.equal(id('запусти цмдшку'), 'cmd.exe');
  assert.equal(id('давай запусти powershell'), 'powershell.exe');
  assert.equal(id('открой виндовс терминал'), 'wt.exe');
  assert.equal(id('открой ворд'), undefined);
});

test('open_settings is one of her tools', () => {
  assert.ok(pc.TOOLS.some((t) => t.function.name === 'open_settings'));
});

test('v48: a program found by her file index when it is in no menu, never an installer or a helper', async () => {
  const Module = require('node:module');
  const load = Module._load;
  const paths = ['D:\\Games\\NextGenUp\\unins000.exe', 'D:\\Games\\NextGenUp\\NextGenUp.exe', 'D:\\Games\\NextGenUp\\CrashReporter.exe'];
  Module._load = function (request, ...rest) {
    if (request === './everything') return { search: async (q) => (/next/.test(q) ? paths.map((p) => ({ path: p, name: p.split('\\').pop() })) : []) };
    return load.call(this, request, ...rest);
  };
  try {
    const found = await launch.fromIndex('открой next gen up');
    assert.equal(found?.id, 'D:\\Games\\NextGenUp\\NextGenUp.exe');
    assert.equal(found.kind, 'path');
  } finally {
    Module._load = load;
  }
});

test('v49: "открой резюме" opens your file wherever it is, your own folders first, never a program', async () => {
  const Module = require('node:module');
  const load = Module._load;
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-files-'));
  const desk = path.join(dir, 'Desktop');
  fs.mkdirSync(desk);
  const files = [path.join(dir, 'Old', 'резюме шаблон.exe'), path.join(dir, 'Other', 'Резюме Лунев (копия старая).docx'), path.join(desk, 'Резюме Лунев.docx')];
  for (const f of files) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); }
  // A synthetic user folder: the real temp directory is intentionally excluded
  // by production search, so it must not be used as the indexed path here.
  const win = (p) => p.replace(dir, 'D:\\CapriTest').replace(/\//g, '\\');
  Module._load = function (request, ...rest) {
    if (request === './everything') return { search: async (q) => (/резю/.test(q) ? files.map((p) => ({ path: win(p), name: path.basename(p) })) : []) };
    return load.call(this, request, ...rest);
  };
  const real = fs.statSync;
  fs.statSync = (p, ...a) => real(String(p).replace('D:\\CapriTest', dir).replace(/\\/g, '/'), ...a);
  try {
    const found = await launch.fromFiles('открой резюме лунева');
    assert.equal(found.id, win(files[2]));
    assert.equal(await launch.fromFiles('открой файл которого нет'), null);
  } finally {
    Module._load = load;
    fs.statSync = real;
  }
});

test('v49: a program said with a typo is still found', () => {
  const items = [{ name: 'Terraria', kind: 'steam', id: '105600' }, { name: 'Discord', kind: 'app', id: 'd' }];
  assert.equal(launch.match(items, 'запусти rerraria')?.id, '105600');
  assert.equal(launch.match(items, 'открой discrod')?.id, 'd');
  assert.equal(launch.match(items, 'открой блокнот'), null);
});
