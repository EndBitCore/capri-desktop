'use strict';
// Her hands on files: documents made and read back, edits asked first, code checked by a real parser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-hands-'));
let clip = '';
const opened = [];
const trashed = [];
const fakeElectron = {
  app: { getPath: (name) => path.join(home, { desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' }[name] || name) },
  shell: { openPath: async (p) => { opened.push(p); return ''; }, openExternal: async () => {}, showItemInFolder: () => {}, trashItem: async (p) => { trashed.push(p); fs.rmSync(p, { recursive: true }); } },
  clipboard: { readText: () => clip, writeText: (t) => { clip = t; } },
  screen: {}, desktopCapturer: {}, safeStorage: { isEncryptionAvailable: () => false },
};
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'electron' ? fakeElectron : load.call(this, request, ...rest); };
const pc = require('../src/main/pctools');
const docs = require('../src/main/docs');
const idx = require('../src/main/fileindex'); // (find_files reaches them later, after the fake Electron is gone)
const all = require('../src/main/everything');
Module._load = load;

test.before(async () => {
  fs.mkdirSync(path.join(home, 'userData'), { recursive: true });
  for (const folder of ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos']) fs.mkdirSync(path.join(home, folder), { recursive: true });
  all.begin({ roots: [home] });
  await idx.start({ roots: ['Desktop', 'Documents', 'Downloads'].map((folder) => path.join(home, folder)) });
});

test.after(() => all.stop());

const yes = { confirm: async () => true };
const no = { confirm: async () => false };

test('note tools create, find, read, append, rename, pin and delete the widget records',async()=>{
 const {desktopNotes}=require('../src/main/desktop-notes');
 const made=await pc.run('save_note',{title:'Voice test',text:'Milk'});
 assert.equal(made.ok,true,made.error);const id=made.note.id;
 assert.ok((await desktopNotes().run('list')).notes.some(n=>n.id===id));
 const found=await pc.run('list_notes',{query:'voice test'});assert.equal(found.notes[0].id,id);
 const appended=await pc.run('save_note',{id,append:true,text:'Tea'});assert.equal(appended.note.text,'Milk\nTea');
 await pc.run('save_note',{id,title:'Shopping',pinned:true});
 const read=await pc.run('read_note',{id});assert.equal(read.note.title,'Shopping');assert.equal(read.note.pinned,true);assert.equal(read.note.text,'Milk\nTea');
 assert.equal((await pc.run('delete_note',{id})).ok,true);
 assert.equal((await pc.run('read_note',{id})).ok,false);
 assert.equal((await pc.run('save_note',{})).ok,false);
});

test('default file-index roots stay within known user folders; explicit roots remain supported', () => {
  const wasHome = os.homedir;
  const wasOneDrive = process.env.OneDrive;
  const oneDrive = path.join(home, 'OneDrive');
  os.homedir = () => home;
  process.env.OneDrive = oneDrive;
  try {
    assert.deepEqual(idx.roots(), ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'OneDrive'].map((name) => path.join(home, name)));
    assert.deepEqual(idx.roots({ roots: [path.join(home, 'custom')] }), [path.join(home, 'custom')]);
  } finally {
    os.homedir = wasHome;
    if (wasOneDrive === undefined) delete process.env.OneDrive;
    else process.env.OneDrive = wasOneDrive;
  }
});

test('a fresh cached index drops entries outside the newly selected roots', async () => {
  const modulePath = require.resolve('../src/main/fileindex');
  const original = require.cache[modulePath];
  const indexData = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-index-migration-'));
  fs.mkdirSync(indexData, { recursive: true });
  const source = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-index-source-'));
  const selected = path.join(source, 'Documents');
  const outside = path.join(source, 'Private');
  fs.mkdirSync(selected); fs.mkdirSync(outside);
  fs.writeFileSync(path.join(selected, 'keep.txt'), 'keep this');
  fs.writeFileSync(path.join(outside, 'old-scope.txt'), 'remove this from the reused cache');
  const freshIndex = () => {
    delete require.cache[modulePath];
    const previousLoad = Module._load;
    Module._load = function (request, ...rest) {
      return request === 'electron' ? { app: { getPath: () => indexData } } : previousLoad.call(this, request, ...rest);
    };
    try { return require(modulePath); }
    finally { Module._load = previousLoad; require.cache[modulePath] = original; }
  };
  try {
    await freshIndex().build({ roots: [source] });
    const reused = freshIndex();
    const status = await reused.start({ roots: [selected] });
    assert.equal(reused.status().files, 1);
    assert.equal(reused.search('keep')[0]?.name, 'keep.txt');
    assert.equal(reused.search('old-scope').length, 0);
  } finally {
    require.cache[modulePath] = original;
  }
});

test('program tools inspect real IDs, clarify ambiguity, confirm once, then uninstall that exact entry',async()=>{
 const software=require('../src/main/software');const saved={programs:software.programs,uninstallExact:software.uninstallExact};
 const one={id:'package-one',name:'Serein',publisher:'Publisher',version:'1.0',kind:'store'};
 let inventory=[one],confirmations=0,removed=[];
 try{
  software.programs=async strict=>{assert.equal(strict,true);return inventory;};
  software.uninstallExact=async id=>{removed.push(id);return {ok:true,removed:true,name:'Serein'};};
  const consent={confirm:async request=>{confirmations++;assert.equal(request.kind,'uninstall');assert.match(request.text,/Serein/);assert.match(request.text,/package-one/);return true;}};
  assert.equal((await pc.run('list_installed_apps',{query:'serein'})).apps[0].id,'package-one');
  assert.equal((await pc.run('uninstall_app',{name:'seiren'},consent)).needsClarification,true);assert.equal(confirmations,0);
  inventory=[one,{...one,id:'package-two'}];
  assert.equal((await pc.run('uninstall_app',{name:'Serein'},consent)).candidates.length,2);assert.equal(confirmations,0);
  assert.equal((await pc.run('uninstall_app',{id:'package-one'},no)).declined,true);assert.deepEqual(removed,[]);
  assert.equal((await pc.run('uninstall_app',{id:'package-one'},consent)).removed,true);assert.equal(confirmations,1);assert.deepEqual(removed,['package-one']);
  inventory=Array.from({length:7},(_,i)=>({...one,id:'id-'+i}));
  const first=await pc.run('list_installed_apps',{}),next=await pc.run('list_installed_apps',{offset:first.nextOffset});assert.equal(first.apps.length,5);assert.equal(next.apps.length,2);assert.equal(next.nextOffset,undefined);
 }finally{Object.assign(software,saved);}
});

test('a Word document is written, opened, and reads back', async () => {
  const r = await pc.run('create_document', { name: 'План', text: '# План\nКупить **молоко**\n- хлеб' }, yes);
  assert.ok(r.ok, r.error);
  assert.equal(r.saved, path.join(home, 'Documents', 'План.docx'));
  assert.deepEqual(opened, [r.saved]);
  const again = await pc.run('create_document', { name: 'План', text: 'x', open: false }, yes);
  assert.equal(path.basename(again.saved), 'План (2).docx');
  const read = await pc.run('read_file', { path: 'Documents/План.docx' }, yes);
  assert.equal(read.text, 'План\nКупить молоко\n• хлеб');
});

test('files: create, no silent overwrite, edit asks, delete asks', async () => {
  assert.ok((await pc.run('create_file', { path: 'Desktop/a.txt', content: 'Привет, мирр' }, yes)).ok);
  assert.match((await pc.run('create_file', { path: 'Desktop/a.txt', content: 'x' }, yes)).error, /already exists/);
  assert.equal((await pc.run('edit_file', { path: 'a.txt', find: 'мирр', replace: 'мир' }, no)).error, 'the user said no');
  assert.equal((await pc.run('edit_file', { path: 'a.txt', find: 'мирр', replace: 'мир' }, yes)).replaced, 1);
  assert.equal(fs.readFileSync(path.join(home, 'Desktop', 'a.txt'), 'utf8'), 'Привет, мир');
  assert.ok((await pc.run('append_to_file', { path: 'a.txt', text: 'ещё' }, yes)).ok);
  assert.ok((await pc.run('make_folder', { path: 'Desktop/Work' }, yes)).ok);
  assert.equal((await pc.run('move_file', { from: 'a.txt', to: 'Desktop/Work' }, yes)).path, path.join(home, 'Desktop', 'Work', 'a.txt'));
  assert.deepEqual((await pc.run('list_folder', { path: 'Desktop/Work' }, yes)).items, ['a.txt (1 KB)'.replace('1 KB', `${fs.statSync(path.join(home, 'Desktop/Work/a.txt')).size} B`)]);
  assert.equal((await pc.run('delete_file', { path: 'Desktop/Work' }, no)).error, 'the user said no');
  assert.ok((await pc.run('delete_file', { path: 'Desktop/Work' }, yes)).ok);
  assert.equal(trashed.length, 1);
});

test('moving an exact file confirms once and rechecks the planned object before changing it',async()=>{
  const from=path.join(home,'Desktop','moving.txt'),to=path.join(home,'Desktop','moved.txt');
  fs.writeFileSync(from,'source');
  let count=0;
  const result=await pc.run('move_file',{from,to},{...yes,confirm:async request=>{
    count++;
    assert.equal(request.kind,'file_plan');
    fs.writeFileSync(to,'appeared');
    return true;
  }});
  assert.equal(count,1);
  assert.equal(result.ok,false);
  assert.equal(fs.readFileSync(from,'utf8'),'source');
  assert.equal(fs.readFileSync(to,'utf8'),'appeared');
  assert.equal((await pc.run('move_file',{from,to},no)).ok,false);
  assert.equal(fs.readFileSync(to,'utf8'),'appeared');
});

test('code is checked by real parsers', async () => {
  const bad = await pc.run('check_code', { code: 'function f( {', language: 'javascript' }, yes);
  assert.equal(bad.ok, true);
  assert.equal(bad.errors.length, 1);
  assert.ok((await pc.run('check_code', { code: 'export const a = 1;', language: 'javascript' }, yes)).errors.length === 0);
  assert.ok((await pc.run('check_code', { code: '{"a":1}', language: 'json' }, yes)).errors.length === 0);
  fs.writeFileSync(path.join(home, 'Desktop', 'x.json'), '{"a":}');
  const json = await pc.run('check_code', { path: 'x.json' }, yes);
  assert.equal(json.syntax_ok, false);
  assert.match(json.errors[0].message, /JSON|token/);
});

test('clipboard tools', async () => {
  await pc.run('set_clipboard', { text: 'hi' }, yes);
  assert.equal((await pc.run('read_clipboard', {}, yes)).text, 'hi');
  assert.ok(docs.resolve('Загрузки/x.zip').endsWith(path.join('Downloads', 'x.zip')));
});

test('clipboard writes wait for Electron and retry a temporarily locked clipboard', async (t) => {
  let attempts = 0;
  t.mock.method(fakeElectron.clipboard, 'writeText', async value => {
    if (++attempts === 1) throw Error('Clipboard busy');
    await new Promise(resolve => setImmediate(resolve));
    clip = value;
  });
  assert.equal(await pc.writeClipboardText('Исправленный текст'), true);
  assert.equal(attempts, 2);
  assert.equal(clip, 'Исправленный текст');
});

test('click_on reads where her eyes say something is, in any of the usual shapes', () => {
  assert.deepEqual(pc.readPoint('{"x": 640, "y": 360}', 1280, 720), { x: 640, y: 360 });
  assert.deepEqual(pc.readPoint('The button is at (100, 200).', 1280, 720), { x: 100, y: 200 });
  assert.deepEqual(pc.readPoint('{"x": 0.5, "y": 0.25}', 1280, 720), { x: 640, y: 180 });
  assert.equal(pc.readPoint('{"x": null, "y": null}', 1280, 720), null);
  assert.equal(pc.readPoint('not found', 1280, 720), null);
  assert.equal(pc.readPoint('{"x": 5000, "y": 5000}', 1280, 720), null);
});

test('a file deleted for good skips the Recycle Bin, and asks first like any delete', async () => {
  const file = path.join(home, 'Desktop', 'junk.tmp');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'x');
  const asked = [];
  const r = await pc.run('delete_file', { path: 'Desktop/junk.tmp', permanent: true }, { confirm: async (a) => { asked.push(a.kind); return true; } });
  assert.equal(r.ok, true);
  assert.ok(!fs.existsSync(file));
  assert.ok(!trashed.includes(file));
  assert.deepEqual(asked, ['erase']);
});

test('her tools know the Recycle Bin', () => {
  const bin = pc.TOOLS.find((t) => t.function.name === 'recycle_bin');
  assert.deepEqual(bin.function.parameters.properties.action.enum, ['info', 'list', 'empty']);
});

test('the clipboard read as a promise (newer Electron) comes back as its text, not "[object Promise]"', async () => {
  const was = fakeElectron.clipboard.readText;
  fakeElectron.clipboard.readText = () => Promise.resolve('привет');
  try {
    const r = await pc.run('read_clipboard', {}, yes);
    assert.equal(r.text, 'привет');
  } finally {
    fakeElectron.clipboard.readText = was;
  }
});

test('find_files: missing search details request clarification instead of an opaque failure', async () => {
  for (const args of [{}, { query: '   ', folder: ' ' }, { kind: 'folder' }]) {
    const r = await pc.run('find_files', args, yes);
    assert.equal(r.ok, false);
    assert.equal(r.needsClarification, true);
    assert.match(r.question, /Какой файл/);
    assert.match(r.recovery, /conversation.*retry find_files/);
    assert.equal(r.files, undefined);
  }
});

test('find_files: what is in a folder (newest first, folders first), and nothing found says what to try', async () => {
  const dl = path.join(home, 'Downloads');
  fs.mkdirSync(path.join(dl, 'Проекты'), { recursive: true });
  fs.writeFileSync(path.join(dl, 'старый.txt'), 'a');
  fs.utimesSync(path.join(dl, 'старый.txt'), new Date(2020, 0, 1), new Date(2020, 0, 1));
  fs.writeFileSync(path.join(dl, 'новый.pdf'), 'b');
  const r = await pc.run('find_files', { query: '', folder: 'загрузки' }, yes);
  assert.ok(r.ok, r.error);
  const names = r.files.map((f) => path.basename(f.path));
  assert.equal(names[0], 'Проекты');
  assert.ok(names.indexOf('новый.pdf') < names.indexOf('старый.txt'));
  assert.equal((await pc.run('find_files', { query: '', folder: 'Downloads', type: 'pdf' }, yes)).files.length, 1);
  const none = await pc.run('find_files', { query: 'zzzz-nothing-like-it' }, yes);
  assert.equal(none.files.length, 0);
  assert.match(none.note, /nothing found/);
});
test('action effects fire only for confirmed successful close and file deletion',async()=>{
 const apps=require('../src/main/apps'),saved={find:apps.find,close:apps.close};let effects=0;
 try{
  apps.find=async()=>({process:'example',name:'Example'});apps.close=async()=>({running:true});
  assert.equal((await pc.run('close_app',{name:'Example'},{confirm:async()=>true,effect:()=>effects++})).ok,false);assert.equal(effects,0);
  apps.close=async()=>({running:false});
  await pc.run('close_app',{name:'Example'},{confirm:async()=>false,effect:()=>effects++});assert.equal(effects,0);
  await pc.run('close_app',{name:'Example'},{confirm:async()=>true,effect:()=>effects++});assert.equal(effects,1);
  const file=path.join(home,'Desktop','fx-test.tmp');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'temporary');
  await pc.run('delete_file',{path:file},{confirm:async()=>false,effect:()=>effects++});assert.equal(effects,1);assert(fs.existsSync(file));
  await pc.run('delete_file',{path:file},{confirm:async()=>true,effect:()=>effects++});assert.equal(effects,2);assert(!fs.existsSync(file));
 }finally{Object.assign(apps,saved);}
});

