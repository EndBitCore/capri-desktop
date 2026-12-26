'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');

test('browser launch raises the internal session while explicit links navigate',async()=>{
  let internal=true;
  const calls=[],load=Module._load;
  Module._load=function(name,...args){
    if(name==='./config')return {load:()=>({browserOnlySearch:internal})};
    if(name==='electron')return {app:{},shell:{openExternal:async url=>calls.push(['external',url])}};
    if(name==='./browser-window')return {open:()=>calls.push(['raise']),navigate:async url=>calls.push(['navigate',url])};
    return load.call(this,name,...args);
  };
  try{
    const routing=require('../src/main/browser-routing');
    await routing.launch();await routing.launch();
    await routing.open('https://example.test/');
    internal=false;await routing.launch();
    assert.deepEqual(calls,[['raise'],['raise'],['navigate','https://example.test/'],['external','https://duckduckgo.com/']]);
  }finally{Module._load=load;}
});
