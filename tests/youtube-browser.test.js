 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
test('YouTube video, fallback search and website all use Capri browser',async()=>{
 const opened=[];const originalLoad=Module._load,originalFetch=global.fetch;
 Module._load=function(name,...args){
  if(name==='electron')return {app:{getPath:()=>'/tmp'},shell:{openExternal(){throw Error('Unexpected external browser');}}};
  if(name==='./browser-window')return {navigate:async url=>{opened.push(url);return url;}};
  return originalLoad.call(this,name,...args);
 };
 try{
  const launch=require('../src/main/launch');
  global.fetch=async()=>({text:async()=> '"videoRenderer":'+JSON.stringify({videoId:'abcdefghijk',title:{runs:[{text:'Never Gonna Give You Up'}]},ownerText:{runs:[{text:'Rick Astley'}]}})});
  const video=await launch.youtube('Never Gonna Give You Up by Rick Astley');
  assert.equal(video.matched,true);assert.equal(opened[0],'https://www.youtube.com/watch?v=abcdefghijk&autoplay=1');
  global.fetch=async()=>{throw Error('Network unavailable');};
  const fallback=await launch.youtube('Some song by Someone');assert.equal(fallback.searchOpened,true);assert.match(opened[1],/^https:\/\/www.youtube.com\/results\?/);
  assert.equal(await launch.site('example.com'),true);assert.equal(opened[2],'https://example.com/');
 }finally{Module._load=originalLoad;global.fetch=originalFetch;}
});
