'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),service=require('../src/main/explorer-service');
test('Explorer creates, lists, renames, copies and moves real files without overwriting',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-explorer-')),src=path.join(root,'src'),dest=path.join(root,'dest');await fs.mkdir(src);await fs.mkdir(dest);await service.create(src,'Папка');await service.create(src,'file.txt','file');await fs.writeFile(path.join(src,'file.txt'),'original');
 const list=await service.list(src);assert.equal(list.rows.length,2);assert.equal(list.rows.find(r=>r.name==='file.txt').bytes,8);
 await service.rename(path.join(src,'file.txt'),'renamed.txt');assert.equal((await service.transfer([path.join(src,'renamed.txt')],dest)).ok,true);assert.equal(await fs.readFile(path.join(dest,'renamed.txt'),'utf8'),'original');
 await assert.rejects(service.transfer([path.join(src,'renamed.txt')],dest),/существует/);assert.equal(await fs.readFile(path.join(src,'renamed.txt'),'utf8'),'original');
 await service.create(src,'move.txt','file');assert.equal((await service.transfer([path.join(src,'move.txt')],dest,{move:true})).ok,true);await assert.rejects(fs.stat(path.join(src,'move.txt')));assert((await fs.stat(path.join(dest,'move.txt'))).isFile());
 await assert.rejects(service.rename(path.join(src,'renamed.txt'),'../escape'),/Недопустимое/);await assert.rejects(service.transfer([src],path.join(src,'Папка')),/внутрь/);
 const props=await service.properties(path.join(dest,'renamed.txt'));assert.equal(props.bytes,8);assert.equal(props.dir,false);
});
test('Explorer rejects roots and reserved names; failed copy leaves originals intact',async()=>{
 assert.throws(()=>service.mutable(path.parse(process.cwd()).root),/корнем/);for(const name of ['CON','nul.txt','..','a/b','a\\b','trailing.',' space'])assert.throws(()=>service.fileName(name));
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-explorer-fail-'));await assert.rejects(service.transfer([path.join(root,'missing')],root));await assert.rejects(service.create(root,'../outside'));
});
