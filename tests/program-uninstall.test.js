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
 const result=await api.uninstallExact('reg-one');assert.equal(result.removed,true);assert.equal(state.scripts.length,1);assert.match(state.scripts[0],/uninstall\.exe/);assert.doesNotMatch(state.scripts[0],/winget uninstall|Remove-Item/);assert.equal(result.leftover_folder,undefined);
});
test('inventory failure cannot confirm removal',async()=>{
 const {api}=load(async()=>({ok:false,output:'registry unavailable'}));
 await assert.rejects(api.uninstallExact('reg-one'),/registry unavailable/);
});
test('unknown exact id never launches an uninstaller',async()=>{
 const {api,state}=load(async()=>({ok:true,output:'[]'}));
 const result=await api.uninstallExact('missing');assert.equal(result.ok,false);assert.equal(state.scripts.length,0);
});
test('empty app identity cannot select the only installed program',async()=>{
 const {api,state}=load(async()=>({ok:true,output:JSON.stringify([{id:'only',name:'Only app',uninstall:'"C:/Only/uninstall.exe"',kind:'program'}])}));
 assert.equal((await api.uninstallExact('')).ok,false);assert.equal(state.scripts.length,0);
});
test('inventory matching is exact or substring, includes aliases, and keeps duplicate registrations visible',()=>{
 const {api}=load(async()=>({ok:true,output:'[]'}));
 const list=[{id:'one',name:'Google Chrome'},{id:'two',name:'Google Chrome'},{id:'three',name:'Chromium'}];
 assert.deepEqual(api.matchingPrograms(list,'chrome').map(p=>p.id),['one','two']);
 assert.deepEqual(api.matchingPrograms(list,'хром').map(p=>p.id),['one','two']);
 assert.deepEqual(api.matchingPrograms(list,''),list);
});
test('selected registration without its own uninstaller is not removed by package name',async()=>{
 const app={id:'reg-one',name:'Example',uninstall:'',quiet:'',kind:'program'};
 const {api,state}=load(async()=>({ok:true,output:JSON.stringify([app])}));
 const result=await api.uninstallExact('reg-one');
 assert.equal(result.removed,false);assert.match(result.error,/no registered uninstaller/i);assert.equal(state.scripts.length,0);
});
test('ordinary uninstall does not choose between duplicate inventory matches',async()=>{
 const first={id:'reg-one',name:'Example',uninstall:'"C:/Example/uninstall.exe"',kind:'program'};
 const second={...first,id:'reg-two'};
 const {api,state}=load(async()=>({ok:true,output:JSON.stringify([first,second])}));
 const result=await api.uninstall('Example');
 assert.equal(result.removed,false);assert.match(result.error,/more than one/i);assert.equal(state.scripts.length,0);
});
test('Store removal targets the exact package id and verifies its disappearance',async()=>{
 const app={id:'Example_1.0_x64__publisher',name:'Example',uninstall:'Example_1.0_x64__publisher',kind:'store'};let calls=0;
 const {api,state}=load(async()=>({ok:true,output:JSON.stringify(++calls===1?[app]:[])}));
 const result=await api.uninstallExact(app.id);
 assert.equal(result.removed,true);assert.match(state.scripts[0],/Remove-AppxPackage -Package 'Example_1\.0_x64__publisher'/);
});
test('exact removal rejects a failed strict post-removal inventory read',async()=>{
 const app={id:'reg-one',name:'Example',uninstall:'"C:/Example/uninstall.exe"',kind:'program'};let calls=0;
 const {api,state}=load(async()=>++calls===1?({ok:true,output:JSON.stringify([app])}):({ok:false,output:'registry unavailable'}));
 await assert.rejects(api.uninstallExact('reg-one'),/registry unavailable/);assert.equal(state.scripts.length,1);
});
