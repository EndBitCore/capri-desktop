const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
test('other-drive search is not exhausted by 300000 earlier matches',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/main/everything-worker.js'),'utf8');
 const api={};
 vm.runInNewContext(source+`
api.run = () => { const col=collector(()=>{},true); col.push(('C:/noise/match.txt'+String.fromCharCode(10)).repeat(300001)+'D:/work/match.txt'+String.fromCharCode(10)); const result=col.end(); blocks=result.blocks;origMem=result.orig; return search({query:'match',under:'d:/',limit:10}); };`,{api,require:id=>id==='node:worker_threads'?{parentPort:{on(){}}}:require(id),process,Buffer,setTimeout,clearTimeout,console});
 assert.deepEqual(Array.from(api.run()),['D:/work/match.txt']);
});
