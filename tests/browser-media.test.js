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
