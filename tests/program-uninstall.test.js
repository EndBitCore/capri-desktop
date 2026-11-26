const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const file=path.resolve(__dirname,'../src/main/software.js');
function load(ps){const module={exports:{}};const state={scripts:[],calls:0};
 const requireStub=id=>id==='./doctor'?{ps}:id==='./launch'?{sound:x=>x}:id==='./unlock'?{read:()=>({killed:[]})}:require(id);
 vm.runInNewContext(fs.readFileSync(file,'utf8')+`
consoleJob = async (title,script) => { state.scripts.push(script); return {ok:true,full:'',output:'',exitCode:0}; };`,{module,require:requireStub,process,console,state,setTimeout,clearTimeout});return {api:module.exports,state};}
test('exact uninstall uses the selected registration and preserves same-name siblings',async()=>{
 const first={id:'reg-one',name:'Example',uninstall:'"C:/Example/uninstall.exe"',kind:'program',folder:''};
 const sibling={...first,id:'reg-two'};let calls=0;
 const {api,state}=load(async()=>({ok:true,output:JSON.stringify(++calls===1?[first,sibling]:[sibling])}));
 const result=await api.uninstallExact('reg-one');assert.equal(result.removed,true);assert.equal(state.scripts.length,1);assert.match(state.scripts[0],/\$w = \$null/);assert.equal(result.leftover_folder,undefined);
});
test('inventory failure cannot confirm removal',async()=>{
 const {api}=load(async()=>({ok:false,output:'registry unavailable'}));
 await assert.rejects(api.uninstallExact('reg-one'),/registry unavailable/);
});
test('unknown exact id never launches an uninstaller',async()=>{
 const {api,state}=load(async()=>({ok:true,output:'[]'}));
 const result=await api.uninstallExact('missing');assert.equal(result.ok,false);assert.equal(state.scripts.length,0);
});
