'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {scan,details}=require('../src/main/storage-view');
test('folder scan measures nested files and marks incomplete scans',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-storage-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(path.join(root,'Games'));await fs.writeFile(path.join(root,'Games','game.exe'),'12345');await fs.writeFile(path.join(root,'empty.txt'),'');
 const result=await scan(root);assert.equal(result.partial,false);assert.equal(result.rows.find(r=>r.name==='Games').bytes,5);assert.equal(result.rows.find(r=>r.name==='empty.txt').bytes,0);
 assert.equal((await scan(root,{maxEntries:0})).partial,true);
 const info=await details({}, {folderOf:()=>path.join(root,'Games')},async()=>({ok:true,output:JSON.stringify([{ProcessId:42,Name:'game.exe',ExecutablePath:path.join(root,'Games','game.exe')},{ProcessId:43,Name:'other.exe',ExecutablePath:path.join(root,'Games-other','other.exe')}])}));
 assert.equal(info.executables.length,1);assert.deepEqual(info.processes.map(p=>p.pid),[42]);
 await assert.rejects(details({}, {folderOf:()=>root},async()=>({ok:false})),/процессы/);
});
