'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createFilePlanner } = require('../src/main/local-file-plan');

test('undo survives restart and refuses to replace an occupied origin', async t=>{
  const {desktop,downloads} = await fixture(t);
  const options = {getPath:key=>({desktop,downloads})[key], journal:path.join(desktop,'undo.json')};
  const source = path.join(desktop,'report.txt');
  await fs.writeFile(source,'original');
  const planner = createFilePlanner(options);
  const plan = await planner.prepare({kind:'move',folder:'desktop',target:'downloads',name:'report.txt'});
  assert.equal((await planner.execute(plan.planId)).ok,true);
  const restarted = createFilePlanner(options);
  await fs.writeFile(source,'new');
  assert.equal((await restarted.prepare({kind:'undo'})).ok,false);
  await fs.unlink(source);
  const undo = await restarted.prepare({kind:'undo'});
  assert.equal((await restarted.execute(undo.planId)).ok,true);
  assert.equal(await fs.readFile(source,'utf8'),'original');
  assert.equal((await restarted.prepare({kind:'undo'})).ok,false);
});

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'capri-planner-'));
  t.after(() => fs.rm(root, { recursive:true, force:true }));
  const desktop = path.join(root,'desktop'), downloads = path.join(root,'downloads');
  await fs.mkdir(desktop); await fs.mkdir(downloads);
  const planner = createFilePlanner({
    getPath: name => name === 'desktop' ? desktop : downloads,
    resolveShortcuts: async paths => Object.fromEntries(paths.map(p => [p, {
      target: p.endsWith('Editor.lnk') ? 'C:\\Program Files\\Editor\\editor.exe' : ''
    }]))
  });
  return { root, desktop, downloads, planner };
}

test('sort plans only recognized shortcuts and executes once', async t => {
  const { desktop, planner } = await fixture(t);
  await fs.writeFile(path.join(desktop,'Game.url'), '[InternetShortcut]\nURL=steam://rungameid/123');
  await fs.writeFile(path.join(desktop,'Editor.lnk'), 'editor');
  await fs.writeFile(path.join(desktop,'Unknown.lnk'), 'unknown');
  await fs.writeFile(path.join(desktop,'notes.txt'), 'notes');
  const plan = await planner.prepare({ kind:'sort', folder:'desktop' });
  assert.ok(plan.planId);
  assert.ok(await fs.stat(path.join(desktop,'Game.url')));
  const result = await planner.execute(plan.planId);
  assert.equal(result.changed, 2); assert.equal(result.verified, true);
  assert.equal(await fs.readFile(path.join(desktop,'Игры','Game.url'),'utf8'), '[InternetShortcut]\nURL=steam://rungameid/123');
  assert.equal(await fs.readFile(path.join(desktop,'Программы','Editor.lnk'),'utf8'), 'editor');
  assert.ok(await fs.stat(path.join(desktop,'Unknown.lnk')));
  assert.equal((await planner.execute(plan.planId)).ok, false);
});

test('scoped text search, rename, move and collision protection', async t => {
  const { desktop, downloads, planner } = await fixture(t);
  await fs.writeFile(path.join(desktop,'a.txt'), 'a');
  await fs.writeFile(path.join(downloads,'b.txt'), 'b');
  const search = {kind:'text-search',folder:'desktop',name:'log.txt',needle:'ошибка'};
  assert.equal((await planner.prepare(search)).ok,false);
  await fs.writeFile(path.join(desktop,'log.txt'),'начало\r\nОШИБКА 1\nещё ошибка');
  const result = await planner.prepare(search);
  assert.match(result.text,/2 · ОШИБКА 1\n3 · ещё ошибка/);
  assert.equal(result.planId,undefined);
  assert.match((await planner.prepare({kind:'list',folder:'desktop'})).text, /a.txt/);
  assert.ok(!(await planner.prepare({kind:'rename',folder:'desktop',name:'a.txt',target:'../bad'})).planId);
  const rename = await planner.prepare({kind:'rename',folder:'desktop',name:'a.txt',target:'b.txt'});
  assert.equal((await planner.execute(rename.planId)).changed, 1);
  const move = await planner.prepare({kind:'move',folder:'desktop',name:'b.txt',target:'downloads'});
  assert.ok(!move.planId);
  assert.equal(await fs.readFile(path.join(downloads,'b.txt'),'utf8'), 'b');
  const move2 = await planner.prepare({kind:'move',folder:'desktop',name:'b.txt',target:'downloads2'});
  assert.ok(!move2.planId);
  await fs.writeFile(path.join(desktop,'c.txt'), 'c');
  const move3 = await planner.prepare({kind:'move',folder:'desktop',name:'c.txt',target:'downloads'});
  assert.equal((await planner.execute(move3.planId)).verified, true);
  assert.equal(await fs.readFile(path.join(downloads,'c.txt'),'utf8'), 'c');
  await assert.rejects(fs.stat(path.join(desktop,'c.txt')), {code:'ENOENT'});
});

test('changed sources, cancellation and expiration prevent execution', async t => {
  const { desktop, planner } = await fixture(t);
  await fs.writeFile(path.join(desktop,'a.txt'), 'a');
  const intent = {kind:'rename',folder:'desktop',name:'a.txt',target:'b.txt'};
  const first = await planner.prepare(intent);
  planner.cancel(first.planId);
  assert.equal((await planner.execute(first.planId)).changed, 0);
  const second = await planner.prepare(intent);
  await fs.writeFile(path.join(desktop,'a.txt'), 'changed');
  assert.equal((await planner.execute(second.planId)).verified, false);
  const expired = createFilePlanner({getPath:()=>desktop,ttl:0});
  const third = await expired.prepare(intent);
  assert.equal((await expired.execute(third.planId)).changed, 0);
});

test('bounded Russian previews and validation', async t => {
  const { desktop, planner } = await fixture(t);
  for (let i=0; i<25; i++) await fs.writeFile(path.join(desktop,'file'+i+'.txt'),'x');
  const list = await planner.prepare({kind:'list',folder:'Рабочий стол'});
  assert.equal(list.ok,true);
  assert.match(list.text,/Всего: 25/);
  assert.match(list.text,/20 из 25/);
  const invalid = await planner.prepare({kind:'rename',name:'file0.txt',target:'CON.txt'});
  assert.equal(invalid.ok,false);
  const large = await fs.open(path.join(desktop,'large.bin'),'w');
  await large.truncate(256*1024*1024+1); await large.close();
  assert.equal((await planner.prepare({kind:'rename',name:'large.bin',target:'new.bin'})).ok,false);
});

test('destination created after planning is never overwritten', async t => {
  const {desktop,planner} = await fixture(t);
  await fs.writeFile(path.join(desktop,'a.txt'),'source');
  const plan = await planner.prepare({kind:'rename',name:'a.txt',target:'b.txt'});
  await fs.writeFile(path.join(desktop,'b.txt'),'existing');
  const result = await planner.execute(plan.planId);
  assert.equal(result.ok,false); assert.equal(result.verified,false); assert.equal(result.changed,0);
  assert.equal(await fs.readFile(path.join(desktop,'a.txt'),'utf8'),'source');
  assert.equal(await fs.readFile(path.join(desktop,'b.txt'),'utf8'),'existing');
});

test('sort refuses redirected category folders', async t => {
  const {desktop,downloads,planner} = await fixture(t);
  await fs.writeFile(path.join(desktop,'Game.url'),'[InternetShortcut]\nURL=steam://rungameid/123');
  try { await fs.symlink(downloads,path.join(desktop,'Игры'),'junction'); }
  catch (e) {
    if (['EPERM','EACCES','ENOTSUP'].includes(e.code)) return t.skip('Создание junction недоступно.');
    throw e;
  }
  const plan = await planner.prepare({kind:'sort'});
  assert.equal(plan.ok,true); assert.equal(plan.planId,undefined);
  assert.ok(await fs.stat(path.join(desktop,'Game.url')));
});
