import {createVinylScratch} from './vinyl-scratch.mjs';
import {PlaybackClock} from './playback-clock.mjs';
import {AudioWaveform} from './audio-waveform.mjs';
import {createRadioDisc} from './radio-disc.mjs';
import {createRadioSpectrum} from './radio-spectrum.mjs';
import {configureWindowEffects,windowArrival,sharpExit,playPinSound} from './window-effects.mjs';

const host=window.player,$=id=>document.getElementById(id),frame=document.querySelector('.frame');
const scratch=createVinylScratch();
const disc=createRadioDisc(),timeline=new PlaybackClock();
const waveform=new AudioWaveform($('radio-wave'),{drawSamples:createRadioSpectrum(disc.state),onStatus:message=>$('radio-wave').title=message});
let media={},closing=false,raf=0,lastPaint=0,fps=60,reduced=false,previousVolume=1,coverUrl='',coverRetry=false;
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
let surfaceHidden=false,progressTimer,ariaProgress='', coastFrame=0;
function stopCoast(){cancelAnimationFrame(coastFrame);coastFrame=0;}
function coastSeek(velocity){
 if(!media.canSeek||Math.abs(velocity)<620)return;
 let at=position(),last=performance.now();
 const step=now=>{
  if(surfaceHidden||closing||!media.canSeek)return stopCoast();
  const dt=Math.min(.05,(now-last)/1000);last=now;
  at+=velocity*dt/360*.15*timeline.duration;
  velocity*=Math.exp(-2.2*dt);
  seek(at);
  if(Math.abs(velocity)>90&&at>0&&at<timeline.duration)coastFrame=requestAnimationFrame(step);
  else stopCoast();
 };
 coastFrame=requestAnimationFrame(step);
}
function paint(now){
 const dt=Math.min(.05,Math.max(0,(now-lastPaint)/1000));
 if(now-lastPaint>=1000/fps-1){lastPaint=now;
  const at=position(),percent=timeline.duration?at/timeline.duration*100:0;
  if(disc.state.vinyl){
    const progress=Math.max(0,Math.min(1,percent/100));
    $('vinyl-tonearm').style.setProperty('--arm-angle',(15-20*progress).toFixed(2)+'deg');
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
  const mode=disc.draw(now/1000,dt,reduced);
  if(mode&&!dragging.size){
    raf=0;
    if(mode==='cruise')progressTimer=setTimeout(startPainting,125);
    return;
  }
 }
 raf=requestAnimationFrame(paint);
}
function startPainting(){clearTimeout(progressTimer);if(surfaceHidden||island&&!expanded||closing)return;if(!raf){lastPaint=performance.now()-1000/fps;raf=requestAnimationFrame(paint);}}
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
document.addEventListener('pointerdown',event=>{
 if(sources.open&&!sources.contains(event.target))sources.open=false;
});
let sourceSignature='';
async function setQueueOpen(open){
 const toggle=$('vinyl-queue-toggle');
 toggle.setAttribute('aria-expanded',String(open));
 frame.classList.toggle('vinyl-queue-open',open);
 toggle.textContent=open?'Скрыть очередь':'Очередь треков';
 const result=await host.action('queue-panel',open);
 if((toggle.getAttribute('aria-expanded')==='true')===open)frame.style.setProperty('--queue-extra',(result.width||0)+'px');
}
$('vinyl-queue-toggle').onclick=()=>{
 const toggle=$('vinyl-queue-toggle');
 $('radio-menu').hidden=true;
 void setQueueOpen(toggle.getAttribute('aria-expanded')!=='true');
};
let vinylArtSlot=0,vinylArtwork='';
const scratchAmount=delta=>delta/360*(disc.state.vinyl?12:.15*timeline.duration);
function placeVinylQueue(queue){
 const cursor=Number(queue.dataset.cursor||0);
 [...(queue.children||[])].forEach((item,index)=>{
   const offset=index-cursor,depth=Math.abs(offset);
   item.classList.toggle('selected',String(index)===queue.dataset.active);
   item.style.transform='translate3d('+([0,10,22][Math.min(2,depth)])+'px,'+(44+offset*44)+'px,0) scale('+(1-Math.min(2,depth)*.08)+')';
   item.style.opacity=depth>1?'0':depth?'0.65':'1';
   item.style.pointerEvents=depth>1?'none':'auto';
   item.tabIndex=depth>1?-1:0;
 });
}
$('vinyl-queue').addEventListener('wheel',event=>{
 event.preventDefault();
 const queue=event.currentTarget;
 queue.dataset.cursor=String(Math.min(queue.children.length-1,Math.max(0,Number(queue.dataset.cursor)+Math.sign(event.deltaY))));
 placeVinylQueue(queue);
},{passive:false});
for(const id of ['repeat','shuffle'])$('vinyl-'+id).onclick=()=>action(id);
function render(state){
 $('vinyl-track-text').textContent=[state.title,state.artist].filter(Boolean).join(' • ');
 $('radio-disc').classList.toggle('is-paused',!state.playing);
 const queue=$('vinyl-queue'),toggle=$('vinyl-queue-toggle');
 const tracks=state.queue||[];
 const rows=tracks.length>1?tracks:[
   ...(state.previous?[{id:'previous',title:'Предыдущий трек'}]:[]),
   {id:'current',title:state.title||'Текущий трек',selected:true},
   ...(state.next?[{id:'next',title:'Следующий трек'}]:[])
 ];
 for(const [id,title] of [['repeat','Повтор трека'],['shuffle','Перемешать']]){
   const button=$('vinyl-'+id);
   button.hidden=!disc.state.vinyl||typeof state[id]!=='boolean';
   button.textContent=title+' · '+(state[id]?'Вкл':'Выкл');
 }
 const signature=JSON.stringify(rows.map(({id,title,artist})=>[id,title,artist]));
 const active=rows.findIndex(t=>t.selected);
 if(queue.dataset.signature!==signature){
   queue.dataset.signature=signature;
   queue.dataset.cursor=String(Math.max(0,active));
   queue.replaceChildren(...(rows.length<2?[]:rows.map(track=>{
     const item=document.createElement('button');
     item.type='button';
     item.className='vinyl-queue-track';
     item.textContent=track.title;
     item.title=track.artist?track.title+' — '+track.artist:track.title;
     item.onclick=()=>track.id==='current'?undefined:
       ['previous','next'].includes(track.id)?action(track.id):action('queue',Number(track.id));
     return item;
   })));
 }
 if(queue.dataset.active!==String(active)){
   queue.dataset.active=String(active);
   if(active>=0)queue.dataset.cursor=String(active);
 }
 placeVinylQueue(queue);
 queue.hidden=toggle.hidden=!disc.state.vinyl||rows.length<2;
 $('vinyl-queue-counter').textContent=tracks.length>1?((active+1)||'—')+' / '+tracks.length:'';
 if(toggle.hidden&&toggle.getAttribute?.('aria-expanded')==='true')void setQueueOpen(false);

 if(state.sources){
   const signature=JSON.stringify([state.sources,state.selected]);
   if(signature!==sourceSignature){
     sourceSignature=signature;
     $('source-label').textContent=state.sources.find(s=>s.key===state.selected)?.title||'Автовыбор';
     const choices=[{key:'',title:'Автовыбор'},...state.sources];
     $('source-options').replaceChildren(...choices.map(source=>{
       const button=document.createElement('button');
       button.type='button';
       button.textContent=source.app ? source.title+' · '+source.app : source.title;
       button.title=source.app||source.title;
       button.setAttribute('aria-pressed',String(state.selected===source.key));
       button.onclick=()=>{sources.open=false;sources.querySelector('summary').focus();action('source',source.key);};
       return button;
     }));
   }
   sources.hidden=false;
   if(state.selected&&!state.sources.some(s=>s.key===state.selected))$('source-label').textContent='Ожидание';
 }
 frame.classList.toggle('no-media',!state.hasMedia);
 $('radio-win').classList.toggle('empty',!state.hasMedia);
 $('radio-menu-stop').textContent=island?'Остановить трек':'Остановить и закрыть';
 $('system-source').textContent=state.external?(state.app||'Windows').split('!')[0].split('.').slice(0,2).join(' '):'CAPRI';
 $('radio-disc').title=state.canSeek?'Скретч и перемотка':'Скретч без перемотки · источник не разрешает поиск';
 $('radio-win').classList.toggle('external',!!state.external);
 const sourceChanged=media.sourceId!==state.sourceId||media.key!==state.key;
 const changed=sourceChanged||media.mediaId!==state.mediaId||media.title!==state.title;
 if(changed){
   stopCoast();
   seekAckUntil=0;
   pending.delete('seek');
   optimistic.delete('seek');
   if(sourceChanged){volumeAckUntil=0;pending.delete('volume');optimistic.delete('volume');}
   scratchTarget=null;
   discPointer=trackPointer=null;
   dragging.clear();
   disc.state.scratching=disc.state.scrubbing=false;
   $('radio-disc').classList.remove('is-scratching');
 }
 if(state.reuseArtwork)state.artwork=media.artwork;
 if(!sourceChanged&&performance.now()<volumeAckUntil&&Math.abs((state.volume??1)-(media.volume??1))>.01)state.volume=media.volume;
 media=state;
 if(changed||performance.now()>=seekAckUntil&&!sending.has('seek')&&!pending.has('seek')&&!dragging.has('seek'))timeline.accept(state);
 waveform.paused=!state.playing||(island&&!expanded);
 disc.setPlaying(Boolean(state.playing));
 $('radio-win').classList.toggle('is-playing',disc.state.playing);
 $('now').textContent=state.title||'CAPRI';
 $('radio-menu-browser').disabled=!state.hasMedia||state.external;
 $('radio-title').textContent=state.title||'Ожидание музыки';$('radio-title').title=state.title||'';
 $('radio-artist').textContent=state.artist||'';$('radio-bpm').textContent=state.playing?'ON AIR':'PAUSED';
 if($('radio-play').dataset.playing!==String(state.playing)){
 $('radio-play').dataset.playing=String(state.playing);
 $('radio-play').innerHTML=state.playing?'<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>':'<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="7 5 20 12 7 19"/></svg>';
 }
 $('radio-play').setAttribute('aria-label',state.playing?'Пауза':'Воспроизвести');$('radio-play').disabled=!state.canPlay;
 $('radio-prev').disabled=!state.previous;$('radio-next').disabled=!state.next;$('radio-vol').disabled=!state.hasMedia||state.canVolume===false;
 $('radio-mute-btn').disabled=!state.hasMedia||state.canVolume===false;
 $('radio-vol').title=state.external?'Громкость приложения':'Громкость проигрывателя';
 $('radio-mute-btn').title=state.external?'Выключить или вернуть звук приложения':'Выключить или вернуть звук';
 $('radio-pos').textContent=stamp(position());$('radio-dur').textContent=timeline.duration?stamp(timeline.duration):'—:—';
 for(const id of ['radio-track','radio-disc'])$(id).setAttribute('aria-disabled',String(!state.canSeek));
 if(changed){
   disc.clearCover?.();
   coverUrl='';
 }
 artwork();startPainting();
}
$('radio-cover-img').onload=()=>{
 const cover=$('radio-cover-img');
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
$('radio-disc').onpointerdown=e=>{if(e.button!==0||!media.hasMedia)return;e.preventDefault();disc.stopRotation?.();startPainting();scratchTarget=position();discPointer=e.pointerId;$('radio-disc').setPointerCapture(e.pointerId);lastAngle=angle(e);disc.state.scratching=true;dragging.add('seek');$('radio-disc').classList.add('is-scratching');};
$('radio-disc').onpointermove=e=>{if(e.pointerId!==discPointer||scratchTarget===null)return;const next=angle(e);let delta=next-lastAngle;if(delta>180)delta-=360;if(delta< -180)delta+=360;lastAngle=next;disc.state.discAngle+=delta;
 if(!media.muted&&Number($('radio-vol').value)>0)scratch.play(delta,Number($('radio-vol').value)/100);
 const now=performance.now(),dt=Math.max(8,now-lastSpin);lastSpin=now;
 const velocity=Math.max(-1440,Math.min(1440,delta*1000/dt));
 disc.state.discVel=disc.state.discVel*.35+velocity*.65;disc.state.scratchVel=delta;
 if(!media.canSeek)return;scratchTarget=Math.max(0,Math.min(timeline.duration,scratchTarget+scratchAmount(delta)));seek(scratchTarget);};
function release(event){
 if(event?.type==='pointerup'&&trackPointer!==null&&event.pointerId===trackPointer)moveTrack(event);
 const flick=event?.type==='pointerup'&&event.pointerId===discPointer&&performance.now()-lastSpin<=100;
 if(discPointer!==null&&performance.now()-lastSpin>100)disc.state.discVel=0;
 scratchTarget=null;trackPointer=discPointer=null;disc.state.scratching=disc.state.scrubbing=false;$('radio-disc').classList.remove('is-scratching');dragging.clear();for(const name of ['seek','volume'])if(!sending.has(name)&&!pending.has(name))optimistic.delete(name);
 if(flick&&!disc.state.vinyl)coastSeek(disc.state.discVel);
}
for(const id of ['radio-disc','radio-track'])$(id).addEventListener('pointerdown',()=>{stopCoast();lastSpin=performance.now();});
for(const id of ['radio-disc','radio-track','radio-vol'])$(id).addEventListener('lostpointercapture',release);
document.addEventListener('pointerup',release);document.addEventListener('pointercancel',release);window.addEventListener('blur',release);
for(const id of ['radio-disc','radio-track'])$(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();seek(e.key==='Home'?0:e.key==='End'?timeline.duration:position()+(e.key==='ArrowRight'?5:-5));}});
$('radio-win').addEventListener('wheel',e=>{if(!media.canSeek||e.target.closest('input,#sources,#radio-menu,#vinyl-queue'))return;e.preventDefault();const delta=(e.deltaY||e.deltaX)*.28;if(!media.muted&&Number($('radio-vol').value)>0)scratch.play(delta,Number($('radio-vol').value)/100);startPainting();disc.state.discAngle+=delta;disc.state.scrubbing=true;clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>disc.state.scrubbing=false,450);seek(position()+scratchAmount(delta));},{passive:false});
function stop(){stopArmDrag();scratch.stop();clearTimeout(progressTimer);disc.stopRotation?.();waveform.stop();cancelAnimationFrame(raf);raf=0;release();clearTimeout(wheelTimer);}
function close(){if(closing)return;closing=true;host.window('closing');stop();sharpExit(frame,()=>{if(closing)host.window('pause-close');},{sound:false});}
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
   if(open)startPainting();else{clearTimeout(progressTimer);disc.stopRotation?.();cancelAnimationFrame(raf);raf=0;}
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
 }catch{$('reply').textContent='Не удалось получить снимок';}
 finally{$('screen').disabled=false;}
};
$('attached').onclick=()=>{attachment=null;$('attached').hidden=true;};
$('island-chat').onsubmit=async e=>{
 e.preventDefault();
 const text=$('question').value.trim();lastQuestion=text||'Снимок экрана';
 if((!text&&!attachment)||$('send').disabled||$('screen').disabled)return;
 $('send').disabled=true;
 $('reply').textContent='Вы · '+(text||'Снимок экрана')+'\nКапри · …';
 try{
   if(!await host.chat(text,attachment?[attachment.path]:[]))throw Error();
   $('question').value='';$('attached').onclick();
 }catch{$('reply').textContent='Не удалось отправить сообщение';}
 finally{$('send').disabled=false;}
};
let lastQuestion='';
host.onChat?.(({live,history})=>{
 if(!island)return;
 const user=history?.findLast(m=>m.role==='user');
 if(user)lastQuestion=user.content;
 const answer=live?.text||live?.error||(history?.at(-1)?.role==='assistant'?history.at(-1).content:'');
 if(answer)$('reply').textContent=(lastQuestion?'Вы · '+lastQuestion+'\n':'')+'Капри · '+answer;
});
let timers=[],clockTimer;
function tick(){
 const date=new Date();
 $('clock').textContent=date.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
 $('today').textContent=date.toLocaleDateString('ru-RU',{weekday:'short',day:'numeric',month:'short'});
 const active=timers.filter(t=>t.at>date.getTime());
 const left=t=>{const s=Math.ceil((t.at-date.getTime())/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
 $('countdown').textContent=active.length?'◷ '+left(active[0]):'//';
 if(!host.quick)return;
 const list=$('timers');
 const ids=active.map(t=>t.id).join(',');
 if(list.dataset.ids!==ids){
   list.dataset.ids=ids;list.replaceChildren();
   if(!active.length)list.textContent='Нет активных таймеров';
   for(const t of active){
     const b=document.createElement('button');
     b.title='Отменить таймер';b.onclick=()=>quick('cancel',t.id);list.append(b);
   }
 }
 active.forEach((t,i)=>list.children[i].textContent=left(t)+' ×');
}
async function quick(command,value){
 try{await host.quick(command,value);await configure();}
 catch{$('reply').textContent='Команда недоступна';}
}
for(const n of [5,15,25])$('t'+n).onclick=()=>quick('timer',n);
$('run').onclick=()=>{
 const n=Number($('minutes').value);
 if(!Number.isInteger(n)||n<1||n>1440){$('reply').textContent='Укажите от 1 до 1440 минут';return;}
 quick('timer',n);$('minutes').value='';
};
$('minutes').onkeydown=e=>{if(e.key==='Enter')$('run').click();};
for(const name of ['translate','settings','mute','volup','voldown'])$(name).onclick=()=>quick(name);
async function configure(){const settings=await host.settings();scratch.configure(settings);
 if(frame.dataset.playerStyle!==settings.playerStyle&&$('vinyl-queue-toggle').getAttribute?.('aria-expanded')==='true')void setQueueOpen(false);
 frame.dataset.playerStyle=settings.playerStyle||'classic';
 disc.stopRotation?.();
 disc.state.vinyl=settings.playerStyle==='vinyl';
 startPainting();
 $('radio-menu-pin').textContent=settings.pinned?'Открепить от экрана':'Закрепить поверх окон';
 $('radio-menu-auto').textContent=settings.auto?'Отключить автооткрытие':'Включить автооткрытие';
 timers=(settings.timers||[]).sort((a,b)=>a.at-b.at);
 clearInterval(clockTimer);
 if(settings.island){tick();if(host.quick)clockTimer=setInterval(tick,1000);}
 island=!!settings.island;
 frame.dataset.align=settings.position||'center';
 frame.classList.toggle('island',island);
 expanded=island&&!!settings.expanded;
 frame.classList.toggle('expanded',expanded);
 fps=settings.fps==='anime'?24:Math.max(15,Math.min(60,Number(settings.fps)||60));reduced=settings.motion==='reduced'||settings.motion!=='full'&&matchMedia('(prefers-reduced-motion: reduce)').matches;frame.classList.toggle('calm',reduced);configureWindowEffects(settings);}
await configure();host.onState(render);host.onError(report);host.onChanged(()=>configure().catch(console.error));host.onHidden?.(()=>{frame.classList.remove('vinyl-queue-open');$('vinyl-queue-toggle').setAttribute('aria-expanded','false');frame.style.setProperty('--queue-extra','0px');surfaceHidden=true;clearTimeout(collapseTimer);folding?.cancel();expanded=false;frame.classList.remove('expanded');stop();});host.onShut(close);host.onVisible(()=>{surfaceHidden=false;closing=false;windowArrival(frame,{sound:false});startPainting();});window.addEventListener('pagehide',stop);host.window('ready');
