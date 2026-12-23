import {calm,sfx} from './cpfx.js';
import {FxLayer} from './fx.js';
import {Voice} from './voice.js';
import {fpsValue} from './frame-rate.mjs';
const voice=new Voice();let effectFps=60;
function animateWindow(frame,keyframes,options){
 const animation=frame.animate(keyframes,options);
 const offset=frame.parentElement?.querySelector(':scope > .capri-window-offset');
 if(offset){
  const shadow=offset.animate(keyframes,options),start=document.timeline.currentTime;
  animation.startTime=start;shadow.startTime=start;
  animation.addEventListener('cancel',()=>shadow.cancel(),{once:true});
  animation.finished.then(()=>shadow.cancel(),()=>shadow.cancel());
 }
 return animation;
}
export function playPinSound(pinned){voice.play(pinned?'blip':'tick');}
export function configureWindowEffects(settings={}){voice.configure({muted:Boolean(settings.muted),volume:Math.max(0,Math.min(1,Number(settings.volume??.7)))});effectFps=fpsValue(settings.fps);}
export function transitionBetween(frame,source,target){if(calm()||document.documentElement.dataset.theme==='capri'||!frame||!source||!target)return;const root=frame.getBoundingClientRect(),a=source.getBoundingClientRect(),b=target.getBoundingClientRect();if(!a.width||!b.width)return;const canvas=document.createElement('canvas');canvas.className='window-capri-fx';canvas.setAttribute('aria-hidden','true');frame.append(canvas);const fx=new FxLayer(canvas);fx.maxFps=effectFps;fx.resize(frame.clientWidth,frame.clientHeight);const from={x:a.left+a.width/2-root.left,y:a.top+a.height/2-root.top},to={x:b.left+b.width/2-root.left,y:b.top+b.height/2-root.top};fx.strike(from.x,from.y,{reach:40,count:2,life:150,width:1});fx.travel(from,to,{life:180,reach:35+Math.random()*45,sharp:true});setTimeout(()=>fx.strike(to.x,to.y,{reach:70+Math.random()*45,count:3,life:210,inward:true,width:1.3}),150);setTimeout(()=>{fx.items=[];canvas.remove();},450);}
const arrivals = new WeakMap();
const departures = new WeakMap();
// A window can have several surfaces (the player and its vinyl, for example).
// Only replay the tint. Opening sounds, callbacks and visibility belong to the host.
const surfaces = new Map();
// Windows can report the foreground change before Chromium restores the surface.
let revealUntil = 0;
window.addEventListener('capri:fullscreen-ended', () => {
  revealUntil = performance.now() + 300;
  revealAfterFullscreen();
});
document.addEventListener('visibilitychange', revealAfterFullscreen);
function revealAfterFullscreen() {
  if (document.hidden || performance.now() >= revealUntil) return;
  revealUntil = 0;
  for (const [frame, reduced] of surfaces) {
    if (!frame.isConnected) { surfaces.delete(frame); continue; }
    if (arrivals.has(frame) || frame.closest('.cp-pre,.cp-closing,.window-departing,[hidden]') ||
        reduced() || !frame.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
    redReveal(frame, () => {});
  }
}
export function revealWhenVisible(frame) {
  if (document.hidden) {
    document.addEventListener('visibilitychange', () => revealWhenVisible(frame), {once:true});
    return;
  }
  windowArrival(frame,{sound:false});
}

export function windowArrival(frame, {sound=true,onReady=()=>{},reduced=calm,ready=null,duration=650,fade=false}={}) {
  departures.get(frame)?.();
  surfaces.set(frame, reduced);
  arrivals.get(frame)?.();
  frame.classList.remove('cp-pre','cp-closing','cp-boot','window-departing','glitch');
  if (reduced()) { onReady(); return () => {}; }
  if (sound) voice.play('teleport-in');
  return redReveal(frame, onReady, ready, duration, fade);
}

export function revealContent(frame) {
  if (!calm() && !arrivals.has(frame)) redReveal(frame, () => {});
}

// Composite once over the painted silhouette, including overhanging controls.
let tintId = 0;
function tintSilhouette(frame, closing=false, duration=320) {
  const id = 'capri-tint-' + ++tintId;
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add('window-red-reveal');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('width','0');
  svg.setAttribute('height','0');
  svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="${id}" color-interpolation-filters="sRGB" x="-10%" y="-10%" width="120%" height="120%">
    <feFlood flood-color="#f50044" flood-opacity="${closing ? 0 : 1}">
      <animate attributeName="flood-opacity" begin="indefinite" from="${closing ? 0 : 1}" to="${closing ? 1 : 0}"
        calcMode="spline" keyTimes="0;1" keySplines=".2 .45 .35 1" dur="${closing ? 185 : duration}ms" fill="freeze"/>
    </feFlood>
    <feComposite in2="SourceGraphic" operator="atop"/>
  </filter>`;
  document.body.append(svg);
  const old = frame.style.getPropertyValue('filter');
  const priority = frame.style.getPropertyPriority('filter');
  frame.style.setProperty('filter', `url(#${id})`, 'important');
  return {
    play: () => svg.querySelectorAll('animate').forEach(track => track.beginElement()),
    remove: () => {
      if (old) frame.style.setProperty('filter', old, priority);
      else frame.style.removeProperty('filter');
      svg.remove();
    },
  };
}

function fadeSilhouette(frame, duration) {
  const layer = document.createElement('div');
  layer.className = 'window-arrival-silhouette';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.opacity = '0';
  frame.append(layer);
  let animation;
  return {
    play: () => { animation = layer.animate([{ opacity: 0.76 }, { opacity: 0 }], { duration, easing: 'cubic-bezier(.25,.55,.3,1)', fill: 'both' }); },
    remove: () => { animation?.cancel(); layer.remove(); },
  };
}

function redReveal(frame, onReady, ready = null, duration = 650, fade = false) {
  const {play, remove} = fade ? fadeSilhouette(frame, duration) : tintSilhouette(frame, false, duration);
  let timer, frameRequest, started = false, surfaceReady = !ready;
  const cancel = () => {
    if (arrivals.get(frame) !== cancel) return false;
    arrivals.delete(frame);
    clearTimeout(timer);
    cancelAnimationFrame(frameRequest);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', finish);
    remove();
    return true;
  };
  const finish = () => { if (cancel()) onReady(); };
  const reveal = () => {
    if (started || !surfaceReady || document.hidden || arrivals.get(frame) !== cancel) return;
    started = true;
    // Let Chromium paint the fully red silhouette before starting the fade.
    frameRequest = requestAnimationFrame(() => {
      frameRequest = requestAnimationFrame(() => {
        play();
        timer = setTimeout(finish, duration + 35);
      });
    });
  };
  const onVisibility = () => document.hidden ? (started && finish()) : reveal();
  const markReady = () => {
    if (surfaceReady || arrivals.get(frame) !== cancel) return;
    clearTimeout(timer);
    surfaceReady = true;
    reveal();
  };
  arrivals.set(frame, cancel);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', finish);
  if (ready) {
    timer = setTimeout(markReady, 900);
    ready.then(markReady, markReady);
  } else reveal();
  return cancel;
}
export function sharpExit(frame,done,{sound=true}={}) {
  arrivals.get(frame)?.();
  departures.get(frame)?.();
  frame.classList.add('window-departing');
  if(calm() || document.hidden){frame.classList.add('cp-pre');done();return ()=>{};}
  if(sound)voice.play('teleport-out');
  const {play,remove}=tintSilhouette(frame,true);
  play();
  const animation=animateWindow(frame,[
    {opacity:1},
    {offset:.68,opacity:1},
    {opacity:0},
  ],{duration:250,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
  let active=true;
  const cancel=()=>{
    if(!active)return;
    active=false;
    departures.delete(frame);
    document.removeEventListener('visibilitychange',finish);
    clearTimeout(timer);
    animation.cancel();
    remove();
    frame.classList.remove('window-departing');
  };
  const finish=()=>{if(active){frame.classList.add('cp-pre');cancel();done();}};
  const timer=setTimeout(finish,300);
  departures.set(frame,cancel);
  document.addEventListener('visibilitychange',finish);
  animation.finished.then(finish,finish);
  return cancel;
}
export function settingsToPlayer(frame,done){
 if(calm()){done();return;}
 sfx.close();const packet=document.createElement('div');packet.className='player-transfer-packet';packet.textContent='ϟ';packet.setAttribute('aria-hidden','true');frame.append(packet);
 const duration=560,animation=frame.animate([{opacity:1,transform:'translate(0,0) scale(1)'},{offset:.35,opacity:.85,transform:'translate(-5px,2px) scale(.96)'},{offset:.72,opacity:.5,transform:'translate(0,0) scale(.3)'},{opacity:0,transform:'scale(.015)'}],{duration,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
 frame.classList.add('player-handoff');let finished=false,timer;const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();packet.remove();frame.classList.remove('player-handoff');frame.classList.add('cp-pre');done();};
 animation.onfinish=finish;timer=setTimeout(finish,duration+50);return ()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();packet.remove();frame.classList.remove('player-handoff');};
}
