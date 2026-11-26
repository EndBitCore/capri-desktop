 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Module=require('node:module');
test('browser-only search and reading never call the background fetcher or fall back after an error',async()=>{
 const original=Module._load,visited=[];let fail=false;
 Module._load=function(name,...args){if(name==='./config')return {load:()=>({browserOnlySearch:true})};if(name==='./browser-window')return {readPage:async url=>{visited.push(url);if(fail)throw Error('Browser unavailable');return {url,title:'Browser page',text:'Visible page text',results:[{url:'https://example.com/',title:'Result',snippet:'Snippet'}]};}};return original.call(this,name,...args);};
 try{const web=require('../src/main/web');web._setFetch(()=>{throw Error('Background fetch forbidden');});const result=await web.lookup('test');assert.equal(result.results[0].title,'Result');assert.deepEqual(result.pages,[]);assert.equal(visited.length,1);assert.match(visited[0],/^https:\/\/www.google.com\/search/);assert.equal((await web.read('https://example.com/')).text,'Visible page text');fail=true;await assert.rejects(()=>web.lookup('failure'),/Browser unavailable/);}finally{Module._load=original;}
});
test('quick bindings grow beyond five, reject conflicts and reindex after removal',async()=>{
 const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');const start=source.indexOf("    case 'quickBind': {");const body=source.slice(start,source.indexOf("    case 'quickBindFile':",start));
 let cfg={quickBinds:[]};const registered=new Map();const updateConfig=patch=>(cfg={...cfg,...patch});const globalShortcut={register:(key,fn)=>{if(registered.has(key))return false;registered.set(key,fn);return true;},unregister:key=>registered.delete(key),unregisterAll:()=>registered.clear()};
 const calls=[];const runQuickBind=slot=>calls.push(slot);const registerShortcuts=()=>cfg.quickBinds.forEach((b,i)=>{if(b.key)globalShortcut.register(b.key,()=>runQuickBind(i));});
 const context=vm.createContext({config:{load:()=>cfg},updateConfig,globalShortcut,runQuickBind,registerShortcuts,validBindKey:()=>true,SHORTCUTS:{},shortcutKey:()=>''});
 const run=vm.runInContext(`(async arg=>{switch('quickBind'){${body}}})`,context);
 for(let slot=0;slot<8;slot++)await run({slot,key:'Control+Alt+F'+(slot+1),type:'prompt',value:'Task '+slot});assert.equal(cfg.quickBinds.length,8);
 await assert.rejects(()=>run({slot:8,key:cfg.quickBinds[0].key,type:'prompt',value:'Duplicate'}),/already used/);
 await run({slot:2,key:'',type:'prompt',value:'',remove:true});assert.equal(cfg.quickBinds.length,7);registered.get('Control+Alt+F8')();assert.deepEqual(calls,[6]);
 await run({slot:7,key:'',type:'action',value:'browser'});assert.equal(cfg.quickBinds[7].value,'browser');await assert.rejects(()=>run({slot:8,key:'',type:'action',value:'bad'}),/unknown action/);
});
