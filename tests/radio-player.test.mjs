import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PlaybackClock} from '../src/renderer/js/playback-clock.mjs';
import {createRadioSpectrum} from '../src/renderer/js/radio-spectrum.mjs';
import {settleDiscVelocity,isDiscCruising} from '../src/renderer/js/radio-disc.mjs';
import {fpsValue} from '../src/renderer/js/frame-rate.mjs';

test('a released disc flick coasts before settling to motor speed',()=>{
 const after100ms=settleDiscVelocity(180,0,.1);
 assert(after100ms>140,'a quick release retains most of the flick speed');
 assert(after100ms<180,'the disc begins slowing immediately');
 assert(settleDiscVelocity(after100ms,0,.1)<after100ms,'the disc continues to coast down');
});

test('the compositor takes over only after the playing disc reaches motor speed',()=>{
 assert.equal(isDiscCruising(true,false,false,34.4),false,'nearby but unsettled flick speed stays on the animated path');
 assert.equal(isDiscCruising(true,false,false,34.6),true,'steady motor speed can use the compositor');
 assert.equal(isDiscCruising(true,true,false,35),false,'scratching keeps direct rendering');
});

test('RADIOPORT controls the actual source: play, volume, mute, seek, scratch and pause',async()=>{
 const elements=new Map(),events=new Map(),calls=[],callbacks={};
 const element=id=>{if(!elements.has(id))elements.set(id,{id,value:'78',hidden:true,style:{setProperty(){}},dataset:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},addEventListener:(name,fn)=>{events.set(id+':'+name,fn);},setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),removeAttribute(){},replaceChildren(){},closest:()=>null});return elements.get(id);};
 globalThis.document={createElement:()=>element(Symbol()),getElementById:element,querySelector:()=>element('frame'),addEventListener:(name,fn)=>events.set(name,fn)};
 globalThis.window={addEventListener:(name,fn)=>events.set('window:'+name,fn),player:{settings:async()=>({motion:'reduced',island:true}),screenshot:async()=>({path:'screen.png'}),chat:async(...args)=>{calls.push(args);return true;},action:async(name,value)=>{calls.push([name,value]);return {ok:true};},onState:fn=>callbacks.state=fn,onError(){},onChanged(){},onHidden:fn=>callbacks.hidden=fn,onShut(){},onVisible:fn=>callbacks.visible=fn,window(name){calls.push([name]);}}};
 globalThis.matchMedia=()=>({matches:false});globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 const source=fs.readFileSync(new URL('../src/renderer/js/mini-player.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 await new AsyncFunction('PlaybackClock','AudioWaveform','createRadioDisc','createRadioSpectrum','configureWindowEffects','windowArrival','sharpExit','fpsValue','applyTheme',source)(PlaybackClock,class{stop(){}},()=>({state:{},setPlaying(value){this.state.playing=value;},draw(){},palette(){}}),()=>()=>{},()=>{},()=>{},(_frame,done)=>done(),fpsValue,()=>{});
 const state={title:'Real song',artist:'Artist',sourceId:'tab-1',playing:true,hasMedia:true,canPlay:true,canSeek:true,previous:true,next:true,volume:.8,duration:200,position:30};
 callbacks.state({...state});
 assert.equal(element('radio-title').textContent,'Real song');assert.equal(element('radio-bpm').textContent,'ON AIR');
 let titleWrites=0;
 Object.defineProperty(element('radio-title'),'textContent',{get:()=>state.title,set:()=>titleWrites++});
 callbacks.state({...state,position:45});
 assert.equal(titleWrites,0);
 assert.equal(element('radio-pos').textContent,'0:45');
 callbacks.state({...state,title:'Next song',position:45});
 assert.equal(titleWrites,1);
 element('radio-play').onclick();assert.deepEqual(calls.at(-1),['toggle',undefined]);
 element('radio-vol').value='30';element('radio-vol').oninput();await new Promise(resolve=>setTimeout(resolve,110));assert.deepEqual(calls.at(-1),['volume',.3]);
 element('radio-mute-btn').onclick();await new Promise(resolve=>setTimeout(resolve,110));assert.deepEqual(calls.at(-1),['volume',0]);
 events.get('radio-track:keydown')({key:'End',preventDefault(){}});await new Promise(resolve=>setTimeout(resolve,110));assert.deepEqual(calls.at(-1),['seek',200]);
 element('radio-disc').onpointerdown({button:0,pointerId:1,clientX:100,clientY:50,preventDefault(){}});
 element('radio-disc').onpointermove({pointerId:1,clientX:50,clientY:0});await new Promise(resolve=>setTimeout(resolve,110));assert.equal(calls.at(-1)[0],'seek');assert(calls.at(-1)[1]<200,'Disc seeks before pointer release');
 events.get('pointerup')();
 element('frame').onmouseenter();
 assert.deepEqual(calls.at(-1),['expand']);
 await element('screen').onclick();
 assert.equal(element('attached').hidden,false);
 element('question').value='Что на экране?';
 await element('island-chat').onsubmit({preventDefault(){}});
 assert.deepEqual(calls.at(-1),['Что на экране?',['screen.png']]);
 assert.equal(element('attached').hidden,true);
 element('radio-menu-browser').onclick();assert.deepEqual(calls.at(-1),['restore',undefined]);element('radio-menu-stop').onclick();assert.deepEqual(calls.at(-1),['stop',undefined]);
 callbacks.hidden();
});

test('RADIOPORT bars respond to actual samples and settle during silence',()=>{
 const rects=[],ctx={fillRect:(...args)=>rects.push(args)},draw=createRadioSpectrum({palette:['#F51657','#26FF7A']});
 const input={ctx,width:360,height:28,samples:new Float32Array(256).fill(.25)};
 for(let i=0;i<10;i++)draw(input);const active=rects.length;rects.length=0;
 for(let i=0;i<200;i++)draw({...input,samples:new Float32Array(256)});rects.length=0;draw({...input,samples:new Float32Array(256)});
 assert(active>36);assert.equal(rects.length,36,'Silence has only the baseline markers');
});

test('scratch grains follow the hand and stop when muted',async()=>{
 const {AudioWaveform}=await import('../src/renderer/js/audio-waveform.mjs');
 const wave=Object.create(AudioWaveform.prototype),starts=[];
 wave.vinyl={fftSize:3,getFloatTimeDomainData:a=>a.set([1,2,3])};
 wave.context={state:'running',currentTime:1,sampleRate:48000,
   createBiquadFilter:()=>({frequency:{setValueAtTime(hz){assert.equal(hz,1700);}},Q:{},connect(){assert.equal(this.type,'lowpass');}}),
   createBuffer:()=>{const data=new Float32Array(3);return {getChannelData:()=>data};},
   createBufferSource:()=>({connect(){},playbackRate:{},start(){starts.push([...this.buffer.getChannelData()]);},stop(){}}),
   createGain:()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){}})};
 wave.scratch(-5,.6);wave.context.currentTime+=.025;wave.scratch(5,.6);
 wave.context.currentTime+=.1;wave.scratch(5,0);
 const drive=.82+(.3+200/650)*.08;
 const distorted=[1,2,3].map(x=>Math.fround(x*drive/(1+x*drive)));
 assert.deepEqual(starts,[[...distorted].reverse(),distorted]);
 wave.resetScratch();
 wave.vinyl.getFloatTimeDomainData=a=>a.fill(0);
 wave.scratch(5,.6);
 assert.equal(starts.length,2);
});

test('Rust scratch reverses the captured samples and limits peaks',async()=>{
 const bytes=fs.readFileSync(new URL('../src/renderer/js/scratch.wasm',import.meta.url));
 const {instance}=await WebAssembly.instantiate(bytes);
 const {memory,samples,scratch,spectrum}=instance.exports;
 const input=new Float32Array(memory.buffer,samples(),512);
 input.fill(.25);
 const bars=new Float32Array(memory.buffer,spectrum(input.length),72);
 assert.ok(bars.every(value=>Math.abs(value-.35)<.00001));
 input.fill(0);
 const audio=new Float32Array(memory.buffer,samples(),8192);
 audio.set([.25,-.5,1]);
 scratch(true,2);
 assert.deepEqual([...audio.slice(-3)],[Math.fround(2/3),-.5,Math.fround(1/3)]);
});

test('Rust detects beat periods and maps one turn to four beats',async()=>{
 const bytes=fs.readFileSync(new URL('../src/renderer/js/scratch.wasm',import.meta.url));
 const {instance}=await WebAssembly.instantiate(bytes);
 const {memory,samples,tempo,platter_rate}=instance.exports;
 const envelope=new Float32Array(memory.buffer,samples(),1000);
 for(const period of [40,50,75]){
   envelope.fill(0);
   for(let i=0;i<envelope.length;i+=period)envelope[i]=1;
   const bpm=tempo(envelope.length);
   assert.equal(bpm,6000/period);
   assert.equal(platter_rate(360/(4*period/100),bpm*1.5),1);
 }
 envelope.fill(0);
 assert.equal(tempo(envelope.length),0);
});
