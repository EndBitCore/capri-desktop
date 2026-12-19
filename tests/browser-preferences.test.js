 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Module=require('node:module');
test('research retrieves source text without browser tabs even with Capri browser selected',async()=>{
 const original=Module._load,visited=[];let fail=false;
 Module._load=function(name,...args){if(name==='./config')return {load:()=>({browserOnlySearch:true})};if(name==='./browser-window'||name==='./browser-routing')return {readPage:async url=>{visited.push(url);throw Error('Unexpected browser page');},open:async url=>{visited.push(url);}};return original.call(this,name,...args);};
 const web=require('../src/main/web');web._cache.clear();
 web._setFetch(async url=>{
  if(fail)throw Error('Network unavailable');
  const body=url.includes('wikipedia.org/w/api.php')?'{"query":{"search":[]}}':url.includes('duckduckgo')?'<a class="result__a" href="https://example.com/">Result</a>':'<html><title>Source</title><p>Verified source text</p></html>';
  return new Response(body,{headers:{'content-type':url.includes('w/api.php')?'application/json':'text/html'}});
 });
 try{
  const result=await web.lookup('test');assert.equal(result.results[0].title,'Result');assert.match(result.pages[0].text,/Verified source text/);
  assert.match((await web.read('https://example.com/')).text,/Verified source text/);
  fail=true;await assert.rejects(()=>web.lookup('failure'),/Network unavailable/);
  assert.deepEqual(visited,[]);
 }finally{web._setFetch(null);web._cache.clear();Module._load=original;}
});
test('quick bindings grow beyond five, reject conflicts and reindex after removal',async()=>{
 const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');const start=source.indexOf("    case 'quickBind': {");const body=source.slice(start,source.indexOf("    case 'quickBindFile':",start));
 let cfg={quickBinds:[]};const registered=new Map();const updateConfig=patch=>(cfg={...cfg,...patch});const globalShortcut={register:(key,fn)=>{if(registered.has(key))return false;registered.set(key,fn);return true;},unregister:key=>registered.delete(key),unregisterAll:()=>registered.clear()};
 const calls=[];const runQuickBind=slot=>calls.push(slot);const registerShortcuts=()=>cfg.quickBinds.forEach((b,i)=>{if(b.key)globalShortcut.register(b.key,()=>runQuickBind(i));});
 const app={},pin={register(target){assert.equal(target,app);}};
 const context=vm.createContext({app,require(name){assert.equal(name,'./window-pin');return pin;},config:{load:()=>cfg},updateConfig,globalShortcut,runQuickBind,registerShortcuts,validBindKey:()=>true,isMouseBind:()=>false,SHORTCUTS:{},shortcutKey:()=>''});
 const run=vm.runInContext(`(async arg=>{switch('quickBind'){${body}}})`,context);
 for(let slot=0;slot<8;slot++)await run({slot,key:'Control+Alt+F'+(slot+1),type:'prompt',value:'Task '+slot});assert.equal(cfg.quickBinds.length,8);
 await assert.rejects(()=>run({slot:8,key:cfg.quickBinds[0].key,type:'prompt',value:'Duplicate'}),/already used/);
 await run({slot:2,key:'',type:'prompt',value:'',remove:true});assert.equal(cfg.quickBinds.length,7);registered.get('Control+Alt+F8')();assert.deepEqual(calls,[6]);
 await run({slot:7,key:'',type:'action',value:'browser'});assert.equal(cfg.quickBinds[7].value,'browser');await assert.rejects(()=>run({slot:8,key:'',type:'action',value:'bad'}),/unknown action/);
});
