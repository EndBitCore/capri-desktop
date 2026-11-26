'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../src/main');
test('inventory JSON beyond 6000 characters stays complete; diagnostic output stays bounded',async()=>{
 const payload=JSON.stringify(Array.from({length:200},(_,i)=>({id:String(i),name:'Программа '+i,publisher:'Издатель',bytes:123456})));
 assert.ok(payload.length>6000);
 const module={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'doctor.js'),'utf8'),{module,process,console,Buffer,require:id=>id==='node:child_process'?{execFile:(_exe,_args,_opts,callback)=>{callback(null,payload,'warning from stderr');return {stdin:{end(){}}};}}:require(id)});
 const ps=module.exports.ps;
 assert.ok(ps,'PowerShell helper exported');
 const raw=await ps('inventory',60000,{raw:true});assert.equal(JSON.parse(raw.output).length,200);assert.equal(raw.output,payload);
 const bounded=await ps('diagnostic');assert.ok(bounded.output.endsWith('… (cut)'));
 const software={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'software.js'),'utf8'),{module:software,process,console,require:id=>id==='./doctor'?{ps}:id==='./launch'?{sound:x=>x}:require(id)});
 assert.equal((await software.exports.programs(true)).length,200);
});
