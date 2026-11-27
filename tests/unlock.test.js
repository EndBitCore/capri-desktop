'use strict';
// Files Windows won't let go: who holds them is closed, and it's tried again. A program's folder: what counts as one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => os.tmpdir() }, shell: {}, clipboard: {}, nativeImage: {}, screen: {} };
  return load.call(this, req, ...rest);
};
const unlock = require('../src/main/unlock');
const software = require('../src/main/software');
Module._load = load;

test('deleting Capri itself is blocked before closing processes or removing files', async () => {
  const appRoot=path.resolve(__dirname,'..');
  for(const target of [appRoot,path.dirname(appRoot),path.join(appRoot,'src'),process.execPath]) {
    await assert.rejects(unlock.remove(target,{trash:()=>{throw Error('must not be called');}}),{code:'CAPRI_SELF_DELETE'});
  }
  assert(fs.existsSync(path.join(appRoot,'package.json')));
});

test('generic Windows recycle abort is eligible for lock recovery', () => {
  assert.equal(unlock.locked(new Error('Operation was aborted')),true);
  assert.equal(unlock.locked(new Error('stopped')),false);
});

test('recycle abort closes a reported locker and retries the same folder', {skip:process.platform!=='win32'}, async () => {
  const doctor=require('../src/main/doctor'),original=doctor.ps;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-unlock-retry-'));
  const folder=path.join(dir,'target');fs.mkdirSync(folder);
  let scans=0,attempts=0;
  doctor.ps=async()=>({output:++scans===1?'':'закрыт процесс: FixtureLocker'});
  try {
    const result=await unlock.remove(folder,{elevate:false,trash:async file=>{
      assert.equal(file,folder);
      if(++attempts===1)throw Error('Operation was aborted');
      fs.rmdirSync(file);
    }});
    assert.equal(attempts,2);
    assert.deepEqual(result.killed,['FixtureLocker']);
    assert.equal(fs.existsSync(folder),false);
  } finally {doctor.ps=original;if(fs.existsSync(folder))fs.rmdirSync(folder);fs.rmdirSync(dir);}
});

test('what Capri-Free printed, read back', () => {
  const r = unlock.read('Закрываю…\nзакрыт процесс: Discord\nзакрыт процесс: Discord\nоставлен (системный): svchost\nне закрылся: Elevated\nперезапущен проводник\n');
  assert.deepEqual(r, { killed: ['Discord'], kept: ['svchost'], failed: ['Elevated'], explorer: true });
});

test('the PowerShell: whole, quotes of a path can\'t break out, Capri herself is skipped', () => {
  const pre = unlock.prelude();
  assert.match(pre, /Add-Type -TypeDefinition @'\n[\s\S]+\n'@ \}/); // a here-string closes at the start of a line
  assert.ok(pre.includes(`$CapriSkip = @(${process.pid})`));
  for (const [o, c] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.equal(unlock.FREE.split(o).length, unlock.FREE.split(c).length, o + c);
  assert.equal(unlock.call("C:\\it's\\here", { locks: true }), "Capri-Free -Target 'C:\\it''s\\here' -Skip $CapriSkip -SelfDir $CapriSelf -Locks");
  for (const core of ['csrss', 'lsass', 'winlogon', 'svchost', 'MsMpEng']) assert.ok(unlock.FREE.includes(`'${core}'`), core);
});

test('a file deleted at once needs nothing closed; an error that isn\'t "in use" isn\'t hidden', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-del-'));
  const f = path.join(dir, 'a.txt');
  fs.writeFileSync(f, 'x');
  assert.deepEqual(await unlock.remove(f, { forever: true }), { ok: true, killed: [] });
  assert.ok(!fs.existsSync(f));
  const trashed = [];
  fs.writeFileSync(f, 'x');
  await unlock.remove(f, { trash: async (p) => { trashed.push(p); fs.rmSync(p); } });
  assert.deepEqual(trashed, [f]);
  await assert.rejects(unlock.remove(f, { trash: async () => { throw new Error('boom'); } }), /boom/);
  assert.ok(unlock.locked({ code: 'EBUSY' }) && unlock.locked(new Error('The process cannot access the file because it is being used by another process')));
  assert.ok(!unlock.locked(new Error('boom')));
});

test('a program\'s folder: from its record, never Windows, Program Files itself, your folders or Capri\'s', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-pf-'));
  const app = path.join(root, 'Discord');
  fs.mkdirSync(path.join(app, 'uninstall'), { recursive: true });
  const env = { ...process.env };
  try {
    process.env.ProgramFiles = root;
    process.env.SystemRoot = path.join(root, 'Windows');
    assert.equal(software.folderOf({ folder: app }), app);
    assert.equal(software.folderOf({ uninstall: `"${path.join(app, 'uninstall', 'unins000.exe')}" /S` }), app);
    assert.equal(software.folderOf({ icon: `${path.join(app, 'Discord.exe')},0` }), app);
    assert.equal(software.folderOf({ uninstall: 'MsiExec.exe /X{1234}' }), null);
    assert.equal(software.folderOf({ folder: root }), null); // Program Files itself
    assert.ok(!software.safeDir(path.join(root, 'Windows', 'System32')));
    assert.ok(!software.safeDir(os.homedir()));
    assert.ok(!software.safeDir(path.parse(root).root));
    assert.ok(!software.safeDir(path.dirname(process.execPath)));
    assert.ok(!software.safeDir('relative\\dir'));
  } finally {
    process.env.ProgramFiles = env.ProgramFiles;
    process.env.SystemRoot = env.SystemRoot;
    if (env.ProgramFiles === undefined) delete process.env.ProgramFiles;
    if (env.SystemRoot === undefined) delete process.env.SystemRoot;
  }
  assert.ok(software.folderMatches('C:\\Program Files\\Discord', 'Discord'));
  assert.ok(software.folderMatches('C:\\Program Files\\Mozilla Firefox', 'Mozilla Firefox (x64 ru)'));
  assert.ok(!software.folderMatches('C:\\Program Files\\Common Files', 'Discord'));
});
