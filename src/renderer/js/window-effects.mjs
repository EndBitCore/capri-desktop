import {calm,sfx} from './cpfx.js';
import {FxLayer} from './fx.js';
import {Voice} from './voice.js';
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
export function configureWindowEffects(settings={}){voice.configure({muted:Boolean(settings.muted),volume:Math.max(0,Math.min(1,Number(settings.volume??.7)))});effectFps=settings.fps==='anime'?24:settings.fps==='30'?30:60;}
export function transitionBetween(frame,source,target){if(calm()||document.documentElement.dataset.theme==='capri'||!frame||!source||!target)return;const root=frame.getBoundingClientRect(),a=source.getBoundingClientRect(),b=target.getBoundingClientRect();if(!a.width||!b.width)return;const canvas=document.createElement('canvas');canvas.className='window-capri-fx';canvas.setAttribute('aria-hidden','true');frame.append(canvas);const fx=new FxLayer(canvas);fx.maxFps=effectFps;fx.resize(frame.clientWidth,frame.clientHeight);const from={x:a.left+a.width/2-root.left,y:a.top+a.height/2-root.top},to={x:b.left+b.width/2-root.left,y:b.top+b.height/2-root.top};fx.strike(from.x,from.y,{reach:40,count:2,life:150,width:1});fx.travel(from,to,{life:180,reach:35+Math.random()*45,sharp:true});setTimeout(()=>fx.strike(to.x,to.y,{reach:70+Math.random()*45,count:3,life:210,inward:true,width:1.3}),150);setTimeout(()=>{fx.items=[];canvas.remove();},450);}
const arrivals = new WeakMap();
export function windowArrival(frame, {sound=true,onReady=()=>{},reduced=calm}={}) {
  arrivals.get(frame)?.();
  frame.classList.remove('cp-pre','cp-closing','cp-boot','window-departing','glitch');
  if (reduced()) { onReady(); return () => {}; }
  if (sound) voice.play('teleport-in');

  const veil = document.createElement('div');
  veil.className = 'window-red-reveal';
  veil.setAttribute('aria-hidden','true');
  Object.assign(veil.style,{
    position:'absolute',inset:'0',pointerEvents:'none',zIndex:'9998',
    background:'#ff2850',borderRadius:'inherit',clipPath:'var(--window-reveal-clip, inset(0))',
  });
  frame.append(veil);
  const animation = veil.animate([
    {opacity:.94},{offset:.22,opacity:.78},{opacity:0},
  ], {duration:280,easing:'ease-out',fill:'both'});
  let active = true;
  const cancel = () => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    arrivals.delete(frame);
    animation.cancel();
    veil.remove();
  };
  const finish = () => { if (active) { cancel(); onReady(); } };
  const timer = setTimeout(finish,350);
  animation.finished.then(finish,()=>{});
  arrivals.set(frame,cancel);
  return cancel;
}
export function sharpExit(frame,done,{sound=true}={}) {
  arrivals.get(frame)?.();
  frame.classList.add('window-departing');
  if(calm()){frame.classList.add('cp-pre');done();return ()=>{};}
  if(sound)voice.play('teleport-out');
  const animation=animateWindow(frame,[
    {opacity:1,transform:'translateY(0) scale(1)',filter:'blur(0px)'},
    {offset:.68,opacity:.82,transform:'translateY(2px) scale(.99)',filter:'blur(.15px)'},
    {opacity:0,transform:'translateY(7px) scale(.975)',filter:'blur(1px)'},
  ],{duration:250,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
  let active=true;
  const cancel=()=>{
    if(!active)return;
    active=false;
    clearTimeout(timer);
    animation.cancel();
    frame.classList.remove('window-departing');
  };
  const finish=()=>{if(active){frame.classList.add('cp-pre');cancel();done();}};
  const timer=setTimeout(finish,300);
  animation.finished.then(finish,()=>{});
  return cancel;
}
export function settingsToPlayer(frame,done){
 if(calm()){done();return;}
 sfx.close();const packet=document.createElement('div');packet.className='player-transfer-packet';packet.textContent='ϟ';packet.setAttribute('aria-hidden','true');frame.append(packet);
 const duration=560,animation=frame.animate([{opacity:1,transform:'translate(0,0) scale(1)'},{offset:.35,opacity:.85,transform:'translate(-5px,2px) scale(.96)'},{offset:.72,opacity:.5,transform:'translate(0,0) scale(.3)'},{opacity:0,transform:'scale(.015)'}],{duration,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
 frame.classList.add('player-handoff');let finished=false,timer;const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();packet.remove();frame.classList.remove('player-handoff');frame.classList.add('cp-pre');done();};
 animation.onfinish=finish;timer=setTimeout(finish,duration+50);return ()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();packet.remove();frame.classList.remove('player-handoff');};
}
