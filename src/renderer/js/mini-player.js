import * as cp from './cpfx.js';
import { applyTheme } from './themes.mjs';
import {PlaybackClock} from './playback-clock.mjs';
import {AudioWaveform} from './audio-waveform.mjs';
import {icon,applyIcons} from './icons.js';
import {configureWindowEffects,windowArrival,sharpExit} from './window-effects.mjs';
const host=window.player,$=id=>document.getElementById(id),frame=document.querySelector('.frame');let closing=false;
const waveform=new AudioWaveform($('waveform'),{onStatus:message=>$('waveform').title=message});
window.__startSpectrum=async()=>{await waveform.start();host.window($('waveform').dataset.audioState==='live'?'capture-ready':'capture-failed');};
host.onHidden?.(()=>{waveform.stop();cancelAnimationFrame(paintFrame);paintFrame=0;});
window.addEventListener('pagehide',()=>waveform.stop());
const clock=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'0:00';
async function configure(){const settings=await host.settings();applyTheme(settings.theme);cp.setMotion(settings.motion);cp.setFps(settings.fps||'60');configureWindowEffects(settings);}
let mediaState={},paintFrame=0;const timeline=new PlaybackClock();
const dragging=new Set(),pending=new Map(),sending=new Set(),optimistic=new Map(),lastSent=new Map();
async function action(name,value){try{const result=await host.action(name,value);$('status').textContent=result.ok?'RX.ONLINE · ПРОБЕЛ: ПАУЗА · ESC: ЗАКРЫТЬ':result.error;return result;}catch(error){$('status').textContent=error.message;}}
function paint(){
 const seek=$('seek'),volume=$('volume'),at=optimistic.has('seek')?optimistic.get('seek'):timeline.position(),level=optimistic.has('volume')?optimistic.get('volume'):(mediaState.volume??1);
 if(!dragging.has('seek'))seek.value=String(at);const shown=Number(seek.value);seek.style.setProperty('--progress',Math.max(0,Math.min(100,shown/Number(seek.max||1)*100))+'%');$('position').textContent=clock(shown);
 if(!dragging.has('volume'))volume.value=String(level);volume.style.setProperty('--progress',(level*100)+'%');$('volume-value').textContent=Math.round(level*100)+'%';
 paintFrame=requestAnimationFrame(paint);
}
async function sendControl(name){
 if(sending.has(name))return;sending.add(name);
 try{while(pending.has(name)){const delay=(name==='seek'?80:30)-(performance.now()-(lastSent.get(name)||0));if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));const value=pending.get(name);pending.delete(name);lastSent.set(name,performance.now());await action(name,value);if(name==='volume')mediaState.volume=value;}}
 finally{sending.delete(name);if(!dragging.has(name))optimistic.delete(name);}
}
function controlInput(name){const value=Number($(name).value);optimistic.set(name,value);if(name==='seek')timeline.seek(value);pending.set(name,value);sendControl(name);}
for(const name of ['seek','volume']){
 const input=$(name);input.addEventListener('input',()=>controlInput(name));input.addEventListener('change',()=>controlInput(name));
 input.addEventListener('pointerdown',()=>dragging.add(name));
 const release=()=>{dragging.delete(name);if(!sending.has(name))optimistic.delete(name);};input.addEventListener('pointerup',release);input.addEventListener('pointercancel',release);input.addEventListener('lostpointercapture',release);
}
const releaseControls=()=>{for(const name of dragging){dragging.delete(name);if(!sending.has(name))optimistic.delete(name);}};document.addEventListener('pointerup',releaseControls);document.addEventListener('pointercancel',releaseControls);window.addEventListener('blur',releaseControls);
function render(state){
 mediaState=state;if(!sending.has('seek')&&!dragging.has('seek'))timeline.accept(state);if(!paintFrame)paintFrame=requestAnimationFrame(paint);
 $('title').textContent=state.title||'Браузер Capri';$('title').title=state.title||'';$('artist').textContent=state.artist||'Аудио из браузера';$('album').textContent=state.album||'';$('station-title').textContent=state.title||'Браузер Capri';$('station-state').textContent=state.playing?'ON AIR':'PAUSED';try{$('station-title').textContent=new URL(state.source).hostname.toUpperCase()+' — '+(state.title||'Браузер Capri');$('station').textContent=new URL(state.source).hostname.toUpperCase()+' // '+(state.playing?'ON AIR':'PAUSED');}catch{$('station').textContent='BROWSER // LINK';}
 frame.classList.toggle('playing',Boolean(state.playing));$('toggle').replaceChildren(icon(state.playing?'pause':'play'));$('toggle').setAttribute('aria-label',state.playing?'Приостановить':'Воспроизвести');$('toggle').disabled=!state.canPlay;$('previous').disabled=!state.previous;$('next').disabled=!state.next;
 if(!dragging.has('seek'))$('seek').max=String(timeline.duration||100);$('seek').disabled=!state.canSeek;$('duration').textContent=state.duration?clock(state.duration):'LIVE';$('volume').disabled=!state.hasMedia;
 if(state.artwork&&/^https?:\/\//i.test(state.artwork)){if($('art').getAttribute('src')!==state.artwork)$('art').src=state.artwork;$('art').hidden=false;$('cover-fallback').hidden=true;}else{$('art').hidden=true;$('cover-fallback').hidden=false;}
}
$('art').onerror=()=>{$('art').hidden=true;$('cover-fallback').hidden=false;};
const close=()=>{if(closing)return;closing=true;host.window('closing');waveform.stop();sharpExit(frame,()=>{if(closing)host.window('pause-close');});};
$('player-menu-toggle').onclick=()=>{$('player-menu').hidden=!$('player-menu').hidden;$('player-menu-toggle').setAttribute('aria-expanded',String(!$('player-menu').hidden));};
document.addEventListener('pointerdown',event=>{if(!event.target.closest('#player-menu,#player-menu-toggle')){$('player-menu').hidden=true;$('player-menu-toggle').setAttribute('aria-expanded','false');}});
$('close').onclick=close;$('active-station').onclick=()=>action('restore');$('restore').onclick=()=>action('restore');for(const name of ['toggle','previous','next'])$(name).onclick=()=>action(name);
document.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();}if(event.code==='Space'&&!event.target.matches?.('input')){event.preventDefault();action('toggle');}});
cp.install(frame);applyIcons();await configure();host.onState(render);host.onError(message=>$('status').textContent=message);host.onChanged(()=>configure().catch(console.error));host.onVisible(()=>{closing=false;windowArrival(frame,{sound:false});});host.onShut(close);host.window('ready');
