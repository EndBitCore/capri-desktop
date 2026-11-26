'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),archive=require('../src/main/archive-tools'),{zip}=require('../src/main/docs');
test('ZIP and 7z can be browsed, previewed and extracted without overwriting',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-archives-'));
 try{
  const source=path.join(root,'папка & пример');await fs.mkdir(source);await fs.writeFile(path.join(source,'текст.txt'),'Архив Capri');await fs.mkdir(path.join(source,'nested'));await fs.writeFile(path.join(source,'nested','hello.txt'),'hello');
  for(const format of ['zip','7z']){
   const file=path.join(root,'пример.'+format);await archive.create([source],file,format);
   const data=await archive.list(file),member=data.entries.find(e=>e.name.endsWith('текст.txt'));assert(member);assert.equal(member.bytes,Buffer.byteLength('Архив Capri'));
   const output=await archive.extract(file,root);assert.equal(await fs.readFile(path.join(output.path,...member.name.split('/')),'utf8'),'Архив Capri');
   const second=await archive.extract(file,root);assert.notEqual(output.path,second.path);
   const preview=await archive.preview(file,member.name);assert.equal(await fs.readFile(preview.file,'utf8'),'Архив Capri');await preview.dispose();await assert.rejects(fs.stat(preview.file));
   await assert.rejects(archive.create([source],file,format),/существует/);
  }
  const unsafe=path.join(root,'unsafe.zip');await fs.writeFile(unsafe,zip([['../outside.txt','unsafe']]));await assert.rejects(archive.extract(unsafe,root),/небезопасный/);await assert.rejects(fs.stat(path.join(root,'outside.txt')));
  const locked=path.join(root,'locked.7z');await require('node:util').promisify(require('node:child_process').execFile)(path.join(process.env.ProgramFiles||'C:/Program Files','7-Zip','7z.exe'),['a','-t7z','-pdummy-test','-mhe=on','--',locked,path.basename(source)],{cwd:root,windowsHide:true});
  await assert.rejects(archive.list(locked),/password|encrypted/i);const protectedList=await archive.list(locked,'dummy-test');assert(protectedList.entries.some(e=>e.name.endsWith('текст.txt')));const unlocked=await archive.extract(locked,root,undefined,'dummy-test');assert.equal(await fs.readFile(path.join(unlocked.path,path.basename(source),'текст.txt'),'utf8'),'Архив Capri');
  for(const name of ['/absolute','C:/escape','dir/../escape','NUL.txt','folder/evil:ads'])assert.throws(()=>archive.safeName(name));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
