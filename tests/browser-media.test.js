'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');const {stateScript,commandScript}=require('../src/main/browser-media');
test('browser media state and controls operate on the current source without navigation',async()=>{
 const media={paused:false,ended:false,currentSrc:'song',currentTime:12,duration:180,volume:.5,muted:false,pause(){this.paused=true;},async play(){this.paused=false;}},handlers=new Map(),session={playbackState:'playing',metadata:{title:'Track',artist:'Artist',artwork:[]}};
 const events=new Map();media.matches=()=>true;
 const context=vm.createContext({document:{title:'Site',querySelectorAll:()=>[media],addEventListener:(name,fn)=>events.set(name,fn)},navigator:{mediaSession:session},window:{__capriMedia:{has:name=>handlers.has(name),invoke:(name,args)=>handlers.get(name)?.(args)}}});
 assert.equal(vm.runInContext(stateScript,context).title,'Track');await vm.runInContext(commandScript('toggle'),context);assert.equal(media.paused,true);await vm.runInContext(commandScript('toggle'),context);assert.equal(media.paused,false);await vm.runInContext(commandScript('volume',.2),context);assert.equal(media.volume,.2);await vm.runInContext(commandScript('seek',90),context);assert.equal(media.currentTime,90);
 media.volume=1;events.get('volumechange')({target:media});assert.equal(media.volume,.2);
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
