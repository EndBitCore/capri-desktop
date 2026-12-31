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

test('system, portable and Start menu apps distinguish running state from a launch request', {skip:process.platform!=='win32'}, async t => {
  const {EventEmitter}=require('node:events');
  const filename=require.resolve('../src/main/launch');
  const cached=require.cache[filename];
  const original=Module._load;
  let samples=[], launches=0;
  delete require.cache[filename];
  Module._load=function(request,parent,...rest){
    if(parent?.filename===filename){
      if(request==='electron')return {app:{getPath:()=>'/tmp'},shell:{openPath:async()=>{launches++;return '';},openExternal:async()=>{launches++;}}};
      if(request==='./apps')return {powershell:async command=>command.includes('Get-StartApps')?'[{"Name":"Discord","AppID":"DiscordFixture"}]':String(samples.shift() ?? 0)};
      if(request==='node:fs')return {...require(request),existsSync:()=>true};
      if(request==='node:child_process')return {...require(request),
        execFile:(name,_args,_options,callback)=>{if(name==='cmd.exe')launches++;callback(null,'');},
        spawn:()=>{launches++;const child=new EventEmitter();child.unref=()=>{};process.nextTick(()=>child.emit('spawn'));return child;}};
    }
    return original.call(this,request,parent,...rest);
  };
  t.after(()=>{Module._load=original;require.cache[filename]=cached;});
  const subject=require(filename);
  for(const item of [{kind:'system',id:'notepad.exe'},{kind:'path',id:'C:\\Apps\\Sample.exe'},{kind:'app',id:'DiscordFixture'}]){
    for(const [counts,status] of [[[0,1],'running'],[[1],'alreadyRunning'],[[0,0],'launchRequested']]){
      samples=[...counts];
      const before=launches;
      assert.deepEqual(await subject.launch(item),{status});
      assert.equal(launches,before+1);
    }
  }
  await assert.rejects(subject.launch({kind:'system',id:'invalid.exe'}),/not found/);
});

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

test('open_app loads Fortnite from the secondary Epic inventory and falls back to indexed apps and documents', { skip: process.platform !== 'win32' }, async (t) => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-launch-'));
  const inventory = path.join(dir, 'Epic', 'UnrealEngineLauncher');
  const gameFolder = path.join(dir, 'Fortnite');
  const indexedApp = 'C:\\CapriLaunchFixture\\PortableSample.exe';
  const indexedDoc = 'C:\\CapriLaunchFixture\\LaunchNotes.docx';
  const launched = [];
  let running = false;
  fs.mkdirSync(inventory, { recursive: true });
  fs.mkdirSync(gameFolder);
  const sample = path.join(dir, 'sample');
  fs.writeFileSync(sample, 'stub');
  fs.writeFileSync(path.join(inventory, 'LauncherInstalled.dat'), JSON.stringify({
    InstallationList: [{ AppName: 'Fortnite', ArtifactId: 'Fortnite', NamespaceId: 'fn', ItemId: 'catalog-id', InstallLocation: gameFolder }],
  }));
  const previous = process.env.ProgramData;
  process.env.ProgramData = dir;
  const launchPath = require.resolve('../src/main/launch');
  const toolsPath = require.resolve('../src/main/pctools');
  const cached = [require.cache[launchPath], require.cache[toolsPath]];
  delete require.cache[launchPath];
  delete require.cache[toolsPath];
  const restoreLoad = Module._load;
  t.after(() => {
    Module._load = restoreLoad;
    [require.cache[launchPath], require.cache[toolsPath]] = cached;
    if (previous === undefined) delete process.env.ProgramData;
    else process.env.ProgramData = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  Module._load = function (request, parent, ...rest) {
    if (request === 'electron') return {
      app: { getPath: () => path.join(dir, 'Desktop') },
      shell: { openExternal: async uri => launched.push(uri), openPath: async file => { launched.push(file); return file === indexedDoc ? 'Windows refused to open the document' : ''; } },
    };
    if (parent?.filename === launchPath && request === './apps') {
      return { powershell: async command => command.includes('Get-StartApps') ? 'invalid StartApps response' : command.includes('Get-Process') ? (running ? '1' : '0') : '' };
    }
    if (parent?.filename === launchPath && request === 'node:child_process') {
      return { ...require(request), execFile: (_name, _parameters, _options, callback) => callback(null, '') };
    }
    if (parent?.filename === launchPath && request === './everything') {
      return { search: async query => (/portable/i.test(query) ? [indexedApp] : /launchnot/i.test(query) ? [indexedDoc] : []).map(file => ({ path: file, name: path.basename(file) })) };
    }
    if (parent?.filename === launchPath && request === 'node:fs') {
      return { ...fs, existsSync: file => file === indexedApp || file === indexedDoc || fs.existsSync(file), statSync: (file, options) => fs.statSync(file === indexedDoc ? sample : file, options) };
    }
    return restoreLoad.call(this, request, parent, ...rest);
  };
  const tools = require(toolsPath);
  const pending = await tools.run('open_app', { name: 'fortnite' });
  assert.equal(pending.status,'launchRequested');
  assert.equal(pending.requested,'Fortnite');
  assert.equal(pending.opened,undefined);
  assert.equal(tools.quickLine([{name:'open_app',result:pending}],'ru'),null);
  assert.equal((await tools.run('open_app', { name: 'PortableSample' })).ok, true);
  assert.deepEqual(await tools.run('open_app', { name: 'LaunchNotes' }), { ok: false, error: 'Windows refused to open the document' });
  assert.deepEqual(launched, [
    'com.epicgames.launcher://apps/fn%3Acatalog-id%3AFortnite?action=launch&silent=true', indexedApp, indexedDoc,
  ]);
  assert.match((await tools.run('open_app', { name: 'MissingApp' })).error, /no installed app or game/);
  running = true;
  const game = await require(launchPath).find('fortnite');
  const count = launched.length;
  assert.deepEqual(await require(launchPath).launch(game), { status: 'alreadyRunning' });
  assert.equal(launched.length, count, 'a running game does not receive another launch request');
});
