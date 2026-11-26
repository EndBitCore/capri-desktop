'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('folder sizes cache coalesces concurrent scans, survives restart and refreshes explicitly',async()=>{
 const {createScanner}=require('../src/main/storage-view'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-size-cache-'));let scans=0;
 const scanner=async()=>{scans++;await new Promise(r=>setTimeout(r,10));return {rows:[{name:'a',bytes:42}],partial:false}};
 const scan=createScanner(dir,{scanner});const [a,b]=await Promise.all([scan(dir),scan(dir)]);assert.equal(scans,1);assert.equal(a.rows[0].bytes,b.rows[0].bytes);
 assert.equal((await scan(dir)).source,'cache');assert.equal(scans,1);
 const restart=createScanner(dir,{scanner});assert.equal((await restart(dir)).source,'cache');assert.equal(scans,1);
 await restart(dir,{refresh:true});assert.equal(scans,2);
});
test('tiny tiles form an accessible other group and treemap preserves total size',async()=>{
 const {mapItems,parentFolder,bytes}=await import('../src/renderer/js/file-workspace.mjs');const rows=[{id:'big',name:'big',bytes:10000},...Array.from({length:100},(_,i)=>({id:String(i),name:String(i),bytes:1}))];
 const items=mapItems(rows);assert.equal(items.length,2);assert.equal(items[1].children.length,100);assert.equal(items.reduce((n,r)=>n+r.bytes,0),10100);
 assert.equal(parentFolder('F:/'),'');assert.equal(parentFolder('F:/Games/Steam/'),'F:/Games/');assert.equal(bytes(null),'—');assert.equal(bytes(0),'0 Б');
});
