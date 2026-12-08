 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
test('YouTube opens the exact video and leaves navigation alone when confidence is missing',async()=>{
 const opened=[],external=[];let useCapri=true;const originalLoad=Module._load,originalFetch=global.fetch;
 Module._load=function(name,...args){
  if(name==='electron')return {app:{getPath:()=>'/tmp'},shell:{openExternal:async url=>external.push(url)}};
  if(name==='./config')return {load:()=>({browserOnlySearch:useCapri})};
  if(name==='./browser-window')return {navigate:async url=>{opened.push(url);return url;},readPage:async()=>({html:await (await global.fetch()).text()})};
  return originalLoad.call(this,name,...args);
 };
 try{
  const launch=require('../src/main/launch');
  global.fetch=async()=>({text:async()=> '"videoRenderer":'+JSON.stringify({videoId:'abcdefghijk',title:{runs:[{text:'Never Gonna Give You Up'}]},ownerText:{runs:[{text:'Rick Astley'}]}})});
  const video=await launch.youtube('Never Gonna Give You Up by Rick Astley');
  assert.equal(video.matched,true);assert.equal(opened[0],'https://www.youtube.com/watch?v=abcdefghijk&autoplay=1');
  const missing=await launch.youtube('Never Gonna Give You Up by Another Artist');
  assert.equal(missing.reason,'no_match');assert.equal(opened.length,1);
  global.fetch=async()=>{throw Error('Network unavailable');};
  for (const prompt of ['какой-нибудь спокойный мелодинофон', 'спокойную музыку на фон']) {
   const background=await launch.youtube(prompt);
   assert.equal(background.matched,true);assert.equal(opened.at(-1),'https://www.youtube.com/watch?v=UfcAVejslrU&autoplay=1');
  }
  const fallback=await launch.youtube('Some song by Someone');assert.equal(fallback.reason,'unavailable');assert.equal(opened.length,3);
  global.fetch=async()=>({text:async()=> '\"videoRenderer\":'+JSON.stringify({videoId:'lofibeats01',title:{runs:[{text:'lofi hip hop radio - beats to study'}]},ownerText:{runs:[{text:'Music Channel'}]},viewCountText:{simpleText:'500,000 views'},badge:{style:'BADGE_STYLE_TYPE_VERIFIED'}})});
  const mix=await launch.youtube('включи lofi');assert.equal(mix.matched,true);assert.match(opened.at(-1),/watch/);
  global.fetch=async()=>({text:async()=> ''});
  const search=await launch.youtube('включи джаз');assert.equal(search.searchOpened,true);assert.match(opened.at(-1),/results/);
  assert.equal(await launch.site('example.com'),true);assert.equal(opened.at(-1),'https://example.com/');
  const uncertain=await launch.youtube('Ghost Train');assert.equal(uncertain.searchOpened,true);assert.match(uncertain.url,/search_query=Ghost%20Train/);
  useCapri=false;
  const exact=await launch.youtube('https://youtu.be/abcdefghijk',undefined,{destination:'capri',autoplay:false});
  assert.equal(exact.matched,true);assert.deepEqual(external,['https://www.youtube.com/watch?v=abcdefghijk']);
 }finally{Module._load=originalLoad;global.fetch=originalFetch;}
});
