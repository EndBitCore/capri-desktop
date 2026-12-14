'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');const {stateScript,commandScript}=require('../src/main/browser-media');
test('browser media state and controls operate on the current source without navigation',async()=>{
 const media={paused:false,ended:false,currentSrc:'song',currentTime:12,duration:180,volume:.5,muted:false,pause(){this.paused=true;},async play(){this.paused=false;}},handlers=new Map(),session={playbackState:'playing',metadata:{title:'Track',artist:'Artist',artwork:[]}};
 const events=new Map();media.matches=()=>true;
 const context=vm.createContext({document:{title:'Site',querySelectorAll:()=>[media],addEventListener:(name,fn)=>events.set(name,fn)},navigator:{mediaSession:session},window:{__capriMedia:{has:name=>handlers.has(name),invoke:(name,args)=>handlers.get(name)?.(args)}}});
 assert.equal(vm.runInContext(stateScript,context).title,'Track');await vm.runInContext(commandScript('toggle'),context);assert.equal(media.paused,true);await vm.runInContext(commandScript('toggle'),context);assert.equal(media.paused,false);await vm.runInContext(commandScript('volume',.2),context);assert.equal(media.volume,.2);await vm.runInContext(commandScript('seek',90),context);assert.equal(media.currentTime,90);
 media.volume=.6;
 assert.equal(vm.runInContext(stateScript,context).volume,.6);
 await vm.runInContext(commandScript('volume',0),context);
 assert.equal(media.muted,true);
 await vm.runInContext(commandScript('volume',1),context);
 assert.equal(media.volume,1);
 assert.equal(media.muted,false);
 let next=false;handlers.set('nexttrack',()=>next=true);await vm.runInContext(commandScript('next'),context);assert(next);await assert.rejects(vm.runInContext(commandScript('previous'),context),/не предоставляет/);
});

test('a disc flick boosts the real media rate and restores the source speed',async()=>{
 let now=0,tick;
 const listeners=new Map();
 const media={currentSrc:'song',playbackRate:1.25,paused:false,ended:false,
   addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);}};
 const context=vm.createContext({
   document:{querySelectorAll:()=>[media]},window:{},performance:{now:()=>now},
   setInterval(fn){tick=fn;return 1;},clearInterval(){tick=null;}
 });
 const boost=()=>vm.runInContext(commandScript('disc-boost',2),context);
 await boost();
 assert.equal(media.playbackRate,2.5);
 now=700;tick();
 assert.equal(media.playbackRate,1.5625);
 now=1400;tick();
 assert.equal(media.playbackRate,1.25);
 assert.equal(tick,null);
 await boost();
 listeners.get('pause')();
 assert.equal(media.playbackRate,1.25);
 assert.equal(listeners.size,0);
});

test('Yandex Music follows the site volume, including maximum and changes from the site',async()=>{
 let level=.24;
 const context=vm.createContext({
   document:{title:'Track',querySelectorAll:()=>[]},
   navigator:{mediaSession:{metadata:{title:'Track'}}},
   window:{location:{hostname:'music.yandex.ru'},externalAPI:{
     getVolume:()=>level,setVolume:value=>{level=value;},
   }},
 });
 await vm.runInContext(commandScript('volume',1),context);
 assert.equal(level,1);
 level=.34;
 assert.equal(vm.runInContext(stateScript,context).volume,.34);
});

test('platter hold stops audio and release restores original speed and pitch',async()=>{
 let now=0,tick;
 const media={currentSrc:'song',paused:false,ended:false,playbackRate:1.25,preservesPitch:true,
   pause(){this.paused=true;},async play(){this.paused=false;},
   addEventListener(){},removeEventListener(){}};
 const context=vm.createContext({document:{querySelectorAll:()=>[media]},window:{},
   performance:{now:()=>now},setTimeout,clearTimeout,
   setInterval(fn){tick=fn;return 1;},clearInterval(){tick=null;}});
 const run=(name,value)=>vm.runInContext(commandScript(name,value),context);
 await run('disc-hold');
 assert.equal(media.paused,true);
 await run('disc-drive',.5);
 assert.equal(media.playbackRate,.625);
 assert.equal(media.paused,false);
 await run('disc-hold');
 assert.equal(media.paused,true);
 await run('disc-release',2);
 assert.equal(media.playbackRate,2.5);
 assert.equal(media.preservesPitch,false);
 now=500;tick();
 assert.ok(media.playbackRate>1.25&&media.playbackRate<2.5);
 now=4000;tick();
 assert.equal(media.playbackRate,1.25);
 assert.equal(media.preservesPitch,true);
 assert.equal(tick,null);
});
