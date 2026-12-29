import {language,tr,localizePage} from './mini-player-i18n.mjs';
import {PlaybackClock} from './playback-clock.mjs';
import {AudioWaveform,loadScratchProcessor} from './audio-waveform.mjs';
import {createRadioDisc} from './radio-disc.mjs';
import {createRadioSpectrum} from './radio-spectrum.mjs';
import {configureWindowEffects,windowArrival,sharpExit,playPinSound} from './window-effects.mjs';
import {fpsValue} from './frame-rate.mjs';
import {applyTheme} from './themes.mjs';

localizePage();
const host=window.player,$=id=>document.getElementById(id),frame=document.querySelector('.frame');

if (typeof loadScratchProcessor === 'function') {
  loadScratchProcessor().catch(error => console.warn('Scratch DSP fallback', error.message));
}
const disc=createRadioDisc(),timeline=new PlaybackClock();
const waveform=new AudioWaveform($('radio-wave'),{drawSamples:createRadioSpectrum(disc.state),onStatus:message=>$('radio-wave').title=message});
let media={},closing=false,raf=0,lastPaint=0,nextPaint=0,fps=60,reduced=false,previousVolume=1,coverUrl='',coverRetry=false;
const pending=new Map(),sending=new Set(),optimistic=new Map(),lastSent=new Map(),dragging=new Set();
const stamp=seconds=>Number.isFinite(seconds)?Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0'):'0:00';
const report=message=>$('status').textContent=message;
async function action(name,value,target){
 try{const result=await host.action(name,value,target);report(result.ok?'RADIOPORT // CAPRI':result.error);return result;}
 catch(error){report(error.message);return {ok:false};}
}
// Latest-value queues keep disc dragging and volume changes responsive without flooding IPC.
let seekAckUntil=0,volumeAckUntil=0;
async function send(name){
 if(sending.has(name))return;sending.add(name);
 try{while(pending.has(name)){
  const delay=(name==='seek'?(media.external?85:80):30)-(performance.now()-(lastSent.get(name)||0));
  if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
  if(!pending.has(name))break;
  const {value,target}=pending.get(name);pending.delete(name);lastSent.set(name,performance.now());
  const result=await action(name,value,target);
  if(media.sourceId!==target.sourceId||media.key!==target.key||(name!=='volume'&&media.mediaId!==target.mediaId))continue;
  if(result.ok&&name==='volume'){media.volume=value;volumeAckUntil=performance.now()+1500;}
  if(name==='seek')seekAckUntil=result.ok?performance.now()+1500:0;
 }}finally{sending.delete(name);if(!dragging.has(name))optimistic.delete(name);}
}
function control(name,value){startPainting();optimistic.set(name,value);if(name==='seek')timeline.seek(value);pending.set(name,{value,target:{key:media.key,sourceId:media.sourceId,mediaId:media.mediaId}});void send(name);}
function seek(value){if(media.canSeek&&timeline.duration)control('seek',Math.max(0,Math.min(timeline.duration,value)));}
function position(){return optimistic.has('seek')?optimistic.get('seek'):timeline.position();}
let surfaceHidden=false,progressTimer,ariaProgress='',armAngle='';
let heldTrack=null;
let transport=null;
function queueTransport(name,value,target){
 const run=()=>action(name,value,target);
 const current=transport?transport.then(run):run();
 transport=current;
 current.finally(()=>{if(transport===current)transport=null;});
}
function holdRecord(){
 waveform.manual=true;
 waveform.captureGroove?.();
 if(!media.playing||!media.canPlay)return;
 const target={key:media.key,sourceId:media.sourceId,mediaId:media.mediaId};
 const nativeRate=media.canBoostRate&&!media.external;
 heldTrack={target,nativeRate};
 queueTransport(nativeRate?'disc-hold':'pause',undefined,target);
}
function resumeRecord(velocity){
 const held=heldTrack;
 heldTrack=null;
 if(!held)return;
 const rate=Math.max(.25,disc.platterRate?.(velocity)??1);
 queueTransport(held.nativeRate?'disc-release':'play',rate,held.target);
}
let coasting=false;
function playRecord(velocity){
 const level=optimistic.get('volume')??media.volume??1;
 if(!media.muted && level>0)waveform.spin?.(disc.platterRate?.(velocity)??velocity/200,level);
 else waveform.endSpin?.();
}
function paint(now){
 const step=1000/fps;
 const dt=Math.min(step/1000+.05,Math.max(0,(now-lastPaint)/1000));
 if(now>=nextPaint-1){lastPaint=now;
  nextPaint=nextPaint && now-nextPaint<step ? nextPaint+step : now+step;
  const at=position(),percent=timeline.duration?at/timeline.duration*100:0;
  if(disc.state.vinyl){
    const progress=Math.max(0,Math.min(1,percent/100));
    const angle=(15-20*progress).toFixed(2)+'deg';
    if(angle!==armAngle){
      armAngle=angle;
      $('vinyl-tonearm').style.setProperty('--arm-angle',angle);
    }
  }
  const time=stamp(at),progress=percent.toFixed(2)+'%';
  if($('radio-pos').textContent!==time)$('radio-pos').textContent=time;
  if($('radio-track-fill').style.width!==progress)$('radio-track-fill').style.width=progress;
  const ariaKey=time+':'+Math.round(percent);
  if(ariaKey!==ariaProgress){
    ariaProgress=ariaKey;
    for(const id of ['radio-track','radio-disc']){
      $(id).setAttribute('aria-valuenow',String(Math.round(percent)));
      $(id).setAttribute('aria-valuetext',time);
    }
  }
  const level=optimistic.get('volume')??media.volume??1;
  const volumeValue=Math.round(level*100);
  if(!dragging.has('volume')&&Number($('radio-vol').value)!==volumeValue)$('radio-vol').value=String(volumeValue);
  $('radio-mute-btn').classList.toggle('is-muted',level===0);
  if(disc.state.scratching && now-lastSpin>35){
    disc.state.discVel=disc.platterVelocity(disc.state.discVel,0,dt,24);
  }
  if(!disc.state.scratching&&!coasting){
    const bpm=Number(media.bpm)||waveform.bpm;
    disc.state.motor=bpm>=40&&bpm<=240?bpm*1.5:(disc.state.vinyl?200:35);
  }
  const mode=disc.draw(now/1000,dt,reduced);
  if(coasting){
    const motor=media.playing?disc.state.motor:0;
    if(reduced||Math.abs(disc.state.discVel-motor)<70||mode){
      coasting=false;
      waveform.endSpin?.();
    }else playRecord(disc.state.discVel);
  }
  if(mode&&!dragging.size){
    raf=0;
    if(mode==='cruise')progressTimer=setTimeout(startPainting,125);
    return;
  }
 }
 raf=requestAnimationFrame(paint);
}
function canPaint(){return !surfaceHidden&&!document.hidden&&(!island||expanded)&&!closing;}
function startPainting(){clearTimeout(progressTimer);if(!canPaint())return;if(!raf){lastPaint=performance.now()-1000/fps;nextPaint=0;raf=requestAnimationFrame(paint);}}
function syncVisuals(){
 waveform.paused=!media.playing||!canPaint();
 if(canPaint())startPainting();
 else{
   clearTimeout(progressTimer);
   disc.stopRotation?.();
   cancelAnimationFrame(raf);
   raf=0;
 }
}
function artwork(){
 const src=(/^(https?:\/\/|data:image\/(?:png|jpeg|webp);base64,)/i.test(media.artwork||'')?media.artwork:'../../assets/radioport-default.svg');
 if(coverUrl===src)return;coverUrl=src;coverRetry=false;
 const image=$('radio-cover-img');
 if(/^https?:/i.test(src))image.crossOrigin='anonymous';
 else image.removeAttribute('crossorigin');
 image.src=src;
}
host.onResetAudio?.(()=>waveform.stop());
const sources=$('sources');
sources.hidden = true;
let vinylArtSlot=0,vinylArtwork='';
const scratchAmount=delta=>delta/(disc.state.motor||200);
for(const id of ['repeat','shuffle'])$('vinyl-'+id).onclick=()=>action(id);
const trackFields=['title','artist','playing','repeat','shuffle','hasMedia','external','app','canPlay','previous','next','canVolume','canSeek'];
let trackUiDirty=true;
function renderTrack(state){
 $('vinyl-track-text').textContent=[state.title,state.artist].filter(Boolean).join(' • ');
 $('radio-disc').classList.toggle('is-paused',!state.playing);
 for(const [id,title] of [['repeat',tr('Повтор трека')],['shuffle',tr('Перемешать')]]){
   const button=$('vinyl-'+id);
   button.hidden=!disc.state.vinyl||typeof state[id]!=='boolean';
   button.textContent=title+' · '+(state[id]?tr('Вкл'):tr('Выкл'));
 }
 frame.classList.toggle('no-media',!state.hasMedia);
 $('radio-win').classList.toggle('empty',!state.hasMedia);
 $('radio-menu-stop').textContent=island?tr('Остановить трек'):tr('Остановить и закрыть');
 $('system-source').textContent=state.external?(state.app||'Windows').split('!')[0].split('.').slice(0,2).join(' '):'CAPRI';
 $('radio-win').classList.toggle('external',!!state.external);
 $('radio-win').classList.toggle('is-playing',Boolean(state.playing));
 $('now').textContent=state.title||'CAPRI';
 $('radio-menu-browser').disabled=!state.hasMedia||state.external;
 $('radio-title').textContent=state.title||tr('Ожидание музыки');$('radio-title').title=state.title||'';
 $('radio-artist').textContent=state.artist||'';$('radio-bpm').textContent=state.playing?'ON AIR':'PAUSED';
 if($('radio-play').dataset.playing!==String(state.playing)){
 $('radio-play').dataset.playing=String(state.playing);
 $('radio-play').innerHTML=state.playing?'<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>':'<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="7 5 20 12 7 19"/></svg>';
 }
 $('radio-play').setAttribute('aria-label',state.playing?tr('Пауза'):tr('Воспроизвести'));$('radio-play').disabled=!state.canPlay;
 $('radio-prev').disabled=!state.previous;$('radio-next').disabled=!state.next;$('radio-vol').disabled=!state.hasMedia||state.canVolume===false;
 $('radio-mute-btn').disabled=!state.hasMedia||state.canVolume===false;
 $('radio-vol').title=state.external?tr('Громкость приложения'):tr('Громкость проигрывателя');
 $('radio-mute-btn').title=state.external?tr('Выключить или вернуть звук приложения'):tr('Выключить или вернуть звук');
 for(const id of ['radio-track','radio-disc'])$(id).setAttribute('aria-disabled',String(!state.canSeek));
}
function render(state){
 if(trackUiDirty||trackFields.some(key=>state[key]!==media[key])){
   renderTrack(state);
   trackUiDirty=false;
 }
 const sourceChanged=media.sourceId!==state.sourceId||media.key!==state.key;
 const changed=sourceChanged||media.mediaId!==state.mediaId||media.title!==state.title;
 if(changed){
   seekAckUntil=0;
   pending.delete('seek');
   optimistic.delete('seek');
   if(sourceChanged){volumeAckUntil=0;pending.delete('volume');optimistic.delete('volume');}
   heldTrack=null;
   waveform.manual=false;
   coasting=false;
   waveform.resetTempo?.();
   waveform.resetScratch?.();
   scratchTarget=null;
   discPointer=trackPointer=null;
   dragging.clear();
   disc.state.scratching=disc.state.scrubbing=false;
   $('radio-disc').classList.remove('is-scratching');
 }
 if(!changed && (state.reuseArtwork || (!state.artwork && state.hasMedia)))state.artwork=media.artwork;
 if(!sourceChanged&&performance.now()<volumeAckUntil&&Math.abs((state.volume??1)-(media.volume??1))>.01)state.volume=media.volume;
 media=state;
 if(changed||performance.now()>=seekAckUntil&&!sending.has('seek')&&!pending.has('seek')&&!dragging.has('seek'))timeline.accept(state);
 waveform.paused=!state.playing||!canPaint();
 disc.setPlaying(Boolean(state.playing));
 const time=stamp(position()),duration=timeline.duration?stamp(timeline.duration):'—:—';
 if($('radio-pos').textContent!==time)$('radio-pos').textContent=time;
 if($('radio-dur').textContent!==duration)$('radio-dur').textContent=duration;
 if(changed){
   disc.clearCover?.();
   coverUrl='';
 }
 artwork();startPainting();
}
$('radio-cover-img').onload=()=>{
 const cover=$('radio-cover-img');
 $('vinyl-label').classList.toggle('has-cover',!cover.src.endsWith('radioport-default.svg'));
 if(cover.src!==vinylArtwork){
   vinylArtwork=cover.src;
   const layers=[$('vinyl-art-a'),$('vinyl-art-b')];
   vinylArtSlot=1-vinylArtSlot;
   layers[vinylArtSlot].src=cover.src;
   layers.forEach((layer,i)=>layer.classList.toggle('active',i===vinylArtSlot));
 }
 disc.palette($('radio-cover-img'),['#F51657','#26FF7A']);startPainting();};
$('radio-cover-img').onerror=()=>{
 const image=$('radio-cover-img');
 // Retry without CORS mode so remote artwork still displays when its host
 // omits Access-Control-Allow-Origin. Palette extraction will safely fall
 // back in radio-disc.mjs if the image taints its sampling canvas.
 if(/^https?:\/\//i.test(coverUrl)&&!coverRetry){
   coverRetry=true;image.removeAttribute('crossorigin');image.src=coverUrl;return;
 }
 if(!image.src.endsWith('radioport-default.svg')){image.removeAttribute('crossorigin');image.src='../../assets/radioport-default.svg';}
};
for(const [id,name]of [['radio-play','toggle'],['radio-prev','previous'],['radio-next','next'],['radio-menu-browser','restore']])$(id).onclick=()=>{$('radio-menu').hidden=true;action(name,undefined,{sourceId:media.sourceId,mediaId:media.mediaId});};
$('radio-vol').oninput=()=>control('volume',Number($('radio-vol').value)/100);
$('radio-vol').onchange=$('radio-vol').oninput;
$('radio-vol').onpointerdown=()=>dragging.add('volume');
$('radio-mute-btn').onclick=()=>{const level=optimistic.get('volume')??media.volume??1;if(level>0)previousVolume=level;control('volume',level>0?0:previousVolume);};
$('radio-menu-toggle').onclick=()=>{$('radio-menu').hidden=!$('radio-menu').hidden;$('radio-menu-toggle').setAttribute('aria-expanded',String(!$('radio-menu').hidden));};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#radio-menu,#radio-menu-toggle'))$('radio-menu').hidden=true;});
for(const name of ['pin','auto']){
 $('radio-menu-'+name).onclick=async()=>{
   $('radio-menu').hidden=true;
   const result=await action(name);
   if(name==='pin'&&result?.ok)playPinSound(result.pinned);
 };
}
$('radio-menu-stop').onclick=()=>{$('radio-menu').hidden=true;if(island)action('stop');else close();};

const tonearm=$('vinyl-tonearm');
let armDrag=null;
function stopArmDrag(){
 if(!armDrag)return;
 armDrag=null;
 tonearm.classList.remove('is-dragging');
}
function moveArm(event){
 if(armDrag?.pointer!==event.pointerId)return;
 const x=event.clientX-armDrag.x;
 if(!armDrag.moved&&Math.abs(x)<4)return;
 armDrag.moved=true;
 armDrag.position=Math.max(-7,Math.min(68,armDrag.baseX-x*.55));
 tonearm.classList.add('is-dragging');
 tonearm.style.setProperty('--drag-angle',armDrag.position+'deg');
}
tonearm.addEventListener('pointerdown',event=>{
 if(event.button!==0||!disc.state.vinyl||!media.hasMedia||!media.canPlay)return;
 event.stopPropagation();
 event.preventDefault();
 armDrag={
   pointer:event.pointerId,x:event.clientX,
   baseX:parseFloat(tonearm.style.getPropertyValue('--arm-angle'))||0,
   position:0,moved:false,
   target:{sourceId:media.sourceId,key:media.key,mediaId:media.mediaId}
 };
 tonearm.setPointerCapture(event.pointerId);

});
tonearm.addEventListener('pointermove',moveArm);
tonearm.addEventListener('pointerup',event=>{
 if(armDrag?.pointer!==event.pointerId)return;
 event.stopPropagation();
 moveArm(event);
 const {target,moved,position: armAngle}=armDrag;
 stopArmDrag();
 if(target.sourceId!==media.sourceId||target.key!==media.key||target.mediaId!==media.mediaId)return;
 if(!moved){
   void action(media.playing?'pause':'play',undefined,target);
 }else if(armAngle>48){
   if(media.playing)void action('pause',undefined,target);
 }else{
   if(!media.playing)void action('play',undefined,target);
 }
});
tonearm.addEventListener('pointercancel',stopArmDrag);
tonearm.addEventListener('lostpointercapture',stopArmDrag);
tonearm.addEventListener('click',event=>{
 if(event.detail===0&&disc.state.vinyl&&media.hasMedia&&media.canPlay)void action(media.playing?'pause':'play');
});
window.addEventListener('blur',stopArmDrag);

let scratchTarget=null,trackPointer=null,discPointer=null,lastAngle=0,lastSpin=0,wheelTimer;
const angle=e=>{const r=$('radio-disc').getBoundingClientRect();return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2)*180/Math.PI;};
function moveTrack(e){const r=$('radio-track').getBoundingClientRect();seek((e.clientX-r.left)/Math.max(1,r.width)*timeline.duration);}
$('radio-track').onpointerdown=e=>{if(e.button!==0||!media.canSeek)return;e.preventDefault();trackPointer=e.pointerId;$('radio-track').setPointerCapture(e.pointerId);dragging.add('seek');disc.state.scrubbing=true;moveTrack(e);};
$('radio-track').onpointermove=e=>{if(e.pointerId===trackPointer)moveTrack(e);};
$('radio-disc').onpointerdown=e=>{if(e.button!==0||!media.hasMedia)return;e.preventDefault();disc.stopRotation?.();holdRecord();coasting=false;disc.state.discVel=0;startPainting();scratchTarget=position();discPointer=e.pointerId;$('radio-disc').setPointerCapture(e.pointerId);lastAngle=angle(e);disc.state.scratching=true;dragging.add('seek');$('radio-disc').classList.add('is-scratching');};
$('radio-disc').onpointermove=e=>{if(e.pointerId!==discPointer||scratchTarget===null)return;const next=angle(e);let delta=next-lastAngle;if(delta>180)delta-=360;if(delta< -180)delta+=360;lastAngle=next;disc.state.discAngle+=delta;
 const now=performance.now(),dt=Math.max(2,now-lastSpin);
 lastSpin=now;
 const velocity=Math.max(-2880,Math.min(2880,delta*1000/dt));
 disc.state.discVel=disc.platterVelocity?.(disc.state.discVel,velocity,dt/1000,1000/15)??velocity;
 disc.state.scratchVel=delta;
 if(heldTrack?.nativeRate && disc.state.discVel>disc.state.motor*.25){
   if(!heldTrack.driving||now-heldTrack.lastDrive>=32){
     heldTrack.driving=true;
     heldTrack.lastDrive=now;
     queueTransport('disc-drive',disc.platterRate(disc.state.discVel),heldTrack.target);
   }
   waveform.endSpin?.();
   scratchTarget=Math.min(timeline.duration||Infinity,scratchTarget+delta/disc.state.motor);
   return;
 }
 if(heldTrack?.driving){
   heldTrack.driving=false;
   queueTransport('disc-hold',undefined,heldTrack.target);
 }
 playRecord(disc.state.discVel);
 if(!media.canSeek)return;scratchTarget=Math.max(0,Math.min(timeline.duration,scratchTarget+scratchAmount(delta)));seek(scratchTarget);};
function release(event){
 if(event?.type==='pointerup'&&trackPointer!==null&&event.pointerId===trackPointer)moveTrack(event);
 if(event?.pointerId!=null&&discPointer!==null&&event.pointerId!==discPointer)return;
 const wasHeld=discPointer!==null;
 const flick=event?.type==='pointerup'&&event.pointerId===discPointer&&performance.now()-lastSpin<=100;
 if(discPointer!==null&&performance.now()-lastSpin>100)disc.state.discVel=0;
 scratchTarget=null;trackPointer=discPointer=null;disc.state.scratching=disc.state.scrubbing=false;$('radio-disc').classList.remove('is-scratching');dragging.clear();for(const name of ['seek','volume'])if(!sending.has(name)&&!pending.has(name))optimistic.delete(name);
 if(wasHeld){
   waveform.manual=false;
   const velocity=flick?disc.state.discVel:0;
   coasting=velocity < -1.3*disc.state.motor;
   resumeRecord(velocity);
   if(!coasting)waveform.resetScratch?.();
   if(!closing)startPainting();
 }
}
for(const id of ['radio-disc','radio-track'])$(id).addEventListener('pointerdown',()=>{lastSpin=performance.now();});
for(const id of ['radio-disc','radio-track','radio-vol'])$(id).addEventListener('lostpointercapture',release);
document.addEventListener('pointerup',release);document.addEventListener('pointercancel',release);window.addEventListener('blur',release);
for(const id of ['radio-disc','radio-track'])$(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();seek(e.key==='Home'?0:e.key==='End'?timeline.duration:position()+(e.key==='ArrowRight'?5:-5));}});
$('radio-win').addEventListener('wheel',e=>{if(!media.canSeek||e.target.closest('input,#sources,#radio-menu'))return;e.preventDefault();const delta=(e.deltaY||e.deltaX)*.28;const level = Number($('radio-vol').value) / 100;
 if (!media.muted && level > 0) {
   waveform.spin?.(scratchAmount(delta)/.03,level);
 }disc.stopRotation?.();startPainting();disc.state.discAngle+=delta;disc.state.scrubbing=true;clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>disc.state.scrubbing=false,450);seek(position()+scratchAmount(delta));},{passive:false});
function stop(){if(closing)heldTrack=null;coasting=false;stopArmDrag();clearTimeout(progressTimer);disc.stopRotation?.();waveform.stop();cancelAnimationFrame(raf);raf=0;release();clearTimeout(wheelTimer);}
function close(options) {
  if (closing) return;
  closing = true;
  host.window('closing');
  stop();
  sharpExit(frame, () => {
    if (closing) host.window(options?.keepPlaying ? 'hide-after-animation' : 'pause-close');
  }, {sound:false});
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();if(sources.open){sources.open=false;sources.querySelector('summary').focus();return;}if(!$('radio-menu').hidden)$('radio-menu').hidden=true;else if(island){document.activeElement?.blur();unfold(false);}else close();}if(e.code==='Space'&&!e.target.matches('input,button,summary')){e.preventDefault();action('toggle');}});
window.__startSpectrum=async()=>{await waveform.start();host.window($('radio-wave').dataset.audioState==='live'?'capture-ready':'capture-failed');};
let island=false,expanded=false,collapseTimer,attachment=null;
let folding;
function unfold(open){
 folding?.cancel();folding=null;
 clearTimeout(collapseTimer);
 if(!island||expanded===open||closing)return;
 const apply=()=>{
   expanded=open;
   frame.classList.toggle('expanded',open);
   host.window(open?'expand':'collapse');
   syncVisuals();
 };
 if(!open){
   $('radio-menu').hidden=true;
   if(!reduced&&frame.animate){
     folding=frame.animate([{clipPath:'inset(0)'},{clipPath:'inset(0 var(--fold-right) 92% var(--fold-left))'}],
       {duration:185,easing:'cubic-bezier(.45,0,.2,1)'});
     folding.onfinish=()=>{folding=null;if(island&&!closing)apply();};
     return;
   }
 }
 apply();
}
function leave(){
 clearTimeout(collapseTimer);
 collapseTimer=setTimeout(()=>{
   if(!frame.matches(':hover') && !dragging.size && !([$('question'),$('minutes')].includes(document.activeElement)&&document.hasFocus()))unfold(false);
 },350);
}
frame.onmouseenter=()=>unfold(true);
frame.onmouseleave=leave;
$('minutes').onblur=$('question').onblur=leave;
window.addEventListener('blur',()=>{if(island)leave();});
$('screen').onclick=async()=>{
 $('screen').disabled=true;
 try{
   attachment=await host.screenshot();
   $('attached').hidden=!attachment;
   $('question').focus();
 }catch{$('reply').textContent=tr('Не удалось получить снимок');}
 finally{$('screen').disabled=false;}
};
$('attached').onclick=()=>{attachment=null;$('attached').hidden=true;};
$('island-chat').onsubmit=async e=>{
 e.preventDefault();
 const text=$('question').value.trim();lastQuestion=text||tr('Снимок экрана');
 if((!text&&!attachment)||$('send').disabled||$('screen').disabled)return;
 $('send').disabled=true;
 $('reply').textContent=tr('Вы · ')+(text||tr('Снимок экрана'))+'\n'+tr('Капри · ')+'…';
 try{
   if(!await host.chat(text,attachment?[attachment.path]:[]))throw Error();
   $('question').value='';$('attached').onclick();
 }catch{$('reply').textContent=tr('Не удалось отправить сообщение');}
 finally{$('send').disabled=false;}
};
let lastQuestion='';
host.onChat?.(({live,history})=>{
 if(!island)return;
 const user=history?.findLast(m=>m.role==='user');
 if(user)lastQuestion=user.content;
 const answer=live?.text||live?.error||(history?.at(-1)?.role==='assistant'?history.at(-1).content:'');
 if(answer)$('reply').textContent=(lastQuestion?tr('Вы · ')+lastQuestion+'\n':'')+tr('Капри · ')+answer;
});
let timers=[],clockTimer;
function tick(){
 const date=new Date();
 $('clock').textContent=date.toLocaleTimeString((language==='en'?'en-US':'ru-RU'),{hour:'2-digit',minute:'2-digit'});
 $('today').textContent=date.toLocaleDateString((language==='en'?'en-US':'ru-RU'),{weekday:'short',day:'numeric',month:'short'});
 const active=timers.filter(t=>t.at>date.getTime());
 const left=t=>{const s=Math.ceil((t.at-date.getTime())/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
 $('countdown').textContent=active.length?'◷ '+left(active[0]):'//';
 if(!host.quick)return;
 const list=$('timers');
 const ids=active.map(t=>t.id).join(',');
 if(list.dataset.ids!==ids){
   list.dataset.ids=ids;list.replaceChildren();
   if(!active.length)list.textContent=tr('Нет активных таймеров');
   for(const t of active){
     const b=document.createElement('button');
     b.title=tr('Отменить таймер');b.onclick=()=>quick('cancel',t.id);list.append(b);
   }
 }
 active.forEach((t,i)=>list.children[i].textContent=left(t)+' ×');
}
async function quick(command,value){
 try{await host.quick(command,value);await configure();}
 catch{$('reply').textContent=tr('Команда недоступна');}
}
for(const n of [5,15,25])$('t'+n).onclick=()=>quick('timer',n);
$('run').onclick=()=>{
 const n=Number($('minutes').value);
 if(!Number.isInteger(n)||n<1||n>1440){$('reply').textContent=tr('Укажите от 1 до 1440 минут');return;}
 quick('timer',n);$('minutes').value='';
};
$('minutes').onkeydown=e=>{if(e.key==='Enter')$('run').click();};
for(const name of ['translate','settings','mute','volup','voldown'])$(name).onclick=()=>quick(name);
async function configure(){const settings=await host.settings();
 if(settings.lang && settings.lang!==language){localizePage(settings.lang);trackUiDirty=true;}
 applyTheme(settings.theme);
 trackUiDirty ||= island!==!!settings.island||!!disc.state.vinyl!==(settings.playerStyle==='vinyl');
 frame.dataset.playerStyle=settings.playerStyle||'classic';
 disc.stopRotation?.();
 disc.state.vinyl=settings.playerStyle==='vinyl';
 $('radio-menu-pin').textContent=settings.pinned?tr('Открепить от экрана'):tr('Закрепить поверх окон');
 $('radio-menu-auto').textContent=settings.auto?tr('Отключить автооткрытие'):tr('Включить автооткрытие');
 timers=(settings.timers||[]).sort((a,b)=>a.at-b.at);
 clearInterval(clockTimer);
 if(settings.island){tick();if(host.quick)clockTimer=setInterval(tick,1000);}
 island=!!settings.island;
 frame.dataset.align=settings.position||'center';
 frame.classList.toggle('island',island);
 expanded=island&&!!settings.expanded;
 frame.classList.toggle('expanded',expanded);
 syncVisuals();
 const rate=fpsValue(settings.fps);if(fps!==rate){fps=rate;nextPaint=0;}reduced=settings.motion==='reduced'||settings.motion!=='full'&&matchMedia('(prefers-reduced-motion: reduce)').matches;frame.classList.toggle('calm',reduced);configureWindowEffects(settings);}
document.addEventListener('visibilitychange',syncVisuals);
await configure();host.onState(render);host.onError(report);host.onChanged(()=>configure().catch(console.error));host.onHidden?.(()=>{surfaceHidden=true;clearTimeout(collapseTimer);folding?.cancel();expanded=false;frame.classList.remove('expanded');stop();});host.onShut(close);host.onVisible(()=>{surfaceHidden=false;closing=false;frame.classList.remove('cp-pre','window-departing');windowArrival(frame,{sound:false});syncVisuals();});window.addEventListener('pagehide',stop);host.window('ready');
