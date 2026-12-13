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
function lightning(frame,inward){const canvas=document.createElement('canvas');canvas.className='window-capri-fx';canvas.setAttribute('aria-hidden','true');frame.append(canvas);const fx=new FxLayer(canvas),w=frame.clientWidth,h=frame.clientHeight;fx.maxFps=effectFps;fx.resize(w,h);fx.travel({x:inward?0:w*.5,y:inward?h*.75:h*.4},{x:inward?w*.55:w,y:inward?h*.4:h*.1},{life:130,reach:80,sharp:true});fx.strike(w*.55,h*.4,{reach:Math.max(w,h)*.7,count:5,life:320,inward,dir:inward?Math.PI:0,cone:.65,width:2.5});fx.strike(w*.2,h*.5,{reach:Math.max(w,h)*.55,count:3,life:250,inward:true,dir:0,cone:.55,width:2});return ()=>{fx.items=[];canvas.remove();};}
export function transitionBetween(frame,source,target){if(calm()||document.documentElement.dataset.theme==='capri'||!frame||!source||!target)return;const root=frame.getBoundingClientRect(),a=source.getBoundingClientRect(),b=target.getBoundingClientRect();if(!a.width||!b.width)return;const canvas=document.createElement('canvas');canvas.className='window-capri-fx';canvas.setAttribute('aria-hidden','true');frame.append(canvas);const fx=new FxLayer(canvas);fx.maxFps=effectFps;fx.resize(frame.clientWidth,frame.clientHeight);const from={x:a.left+a.width/2-root.left,y:a.top+a.height/2-root.top},to={x:b.left+b.width/2-root.left,y:b.top+b.height/2-root.top};fx.strike(from.x,from.y,{reach:40,count:2,life:150,width:1});fx.travel(from,to,{life:180,reach:35+Math.random()*45,sharp:true});setTimeout(()=>fx.strike(to.x,to.y,{reach:70+Math.random()*45,count:3,life:210,inward:true,width:1.3}),150);setTimeout(()=>{fx.items=[];canvas.remove();},450);}
export function windowArrival(frame,{sound=true,onReady=()=>{},fromCenter=false}={}){
 frame.classList.remove('cp-pre','cp-closing','explorer-desync-running','cp-boot','window-departing');
 if(calm()){onReady();return ()=>{};}if(sound)voice.play('teleport-in');
 if(fromCenter){
  frame.classList.add('window-arriving');
  const veil=document.createElement('div');veil.className='window-arrival-silhouette';veil.setAttribute('aria-hidden','true');frame.append(veil);
  const clear=lightning(frame,true);
  const animation=animateWindow(frame,[
   {transform:'scale(.004)',filter:'brightness(1.8) saturate(1.6)'},
   {offset:.22,transform:'scaleX(1) scaleY(.02)',filter:'brightness(1.6) saturate(1.5)'},
   {offset:.62,transform:'scale(1)',filter:'brightness(1.2) saturate(1.3)'},
   {transform:'none',filter:'none'}
  ],{duration:760,easing:'cubic-bezier(.16,1,.3,1)'});
  const silhouette=veil.animate([{opacity:1,background:'#ff2448'},{offset:.4,opacity:.95,background:'#dc143c'},{offset:.68,opacity:.55,background:'#d51b3d'},{opacity:0,background:'#d51b3d'}],{duration:760,easing:'ease-in-out',fill:'both'});
  let finished=false;const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);clear();veil.remove();frame.classList.remove('window-arriving');onReady();};
  const timer=setTimeout(finish,800);animation.finished.then(finish).catch(()=>{});
  return ()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();silhouette.cancel();clear();veil.remove();frame.classList.remove('window-arriving');};
 }
 const isCapri=document.documentElement.dataset.theme==='capri';
 if(isCapri){
  const anim=frame.animate([{opacity:.35,filter:'brightness(1.25)'},{opacity:1,filter:'none'}],{duration:200,easing:'cubic-bezier(0.16, 1, 0.3, 1)'});
  let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(t);onReady();};const t=setTimeout(finish,220);anim.finished.then(finish).catch(()=>{});
  return ()=>{if(done)return;done=true;clearTimeout(t);anim.cancel();};
 }
 const clear=lightning(frame,true),veil=document.createElement('div');veil.className='window-arrival-silhouette';veil.setAttribute('aria-hidden','true');frame.append(veil);
 const fx=veil.animate([{opacity:0,clipPath:'inset(49% 0 49% 0)',boxShadow:'inset 0 0 0 2px #ffd4dc'},{offset:.18,opacity:.78,clipPath:'inset(0)',boxShadow:'inset 0 0 0 3px #ff889c'},{offset:.42,opacity:.65,clipPath:'inset(0)',boxShadow:'inset 0 0 50px 8px #ff334d'},{opacity:0,clipPath:'inset(0)',boxShadow:'inset 0 0 10px 0 #ff334d'}],{duration:480,easing:'ease-out',fill:'both'});
 const animation=frame.animate([{opacity:.35,filter:'brightness(1.8)'},{offset:.2,opacity:1,filter:'brightness(1.25)'},{opacity:1,filter:'none'}],{duration:480,easing:'ease-out'});
 let finished=false;const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);clear();veil.remove();onReady();};const timer=setTimeout(finish,520);animation.finished.then(finish).catch(()=>{});
 return ()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();fx.cancel();clear();veil.remove();};
}
export function sharpExit(frame,done,{sound=true}={}){frame.classList.add('window-departing');if(calm()){frame.classList.add('cp-pre');done();return ()=>{};}if(document.documentElement.dataset.theme==='capri'){let complete=false;const anim=animateWindow(frame,[{opacity:1,transform:'none'},{opacity:0,transform:'scale(0.985)'}],{duration:150,easing:'cubic-bezier(0.16, 1, 0.3, 1)',fill:'both'});const finish=()=>{if(complete)return;complete=true;clearTimeout(timer);anim.cancel();frame.classList.add('cp-pre');done();};const timer=setTimeout(finish,170);anim.finished.then(finish).catch(()=>{});return ()=>{complete=true;clearTimeout(timer);anim.cancel();frame.classList.remove('window-departing');};}if(sound)voice.play('teleport-out');const clear=lightning(frame,false);let complete=false;const animation=animateWindow(frame,[{opacity:1,transform:'none',filter:'none'},{offset:.18,opacity:1,transform:'translateX(-9px) skewX(1deg)',filter:'brightness(1.7)'},{offset:.4,opacity:.9,transform:'translateX(12px) skewX(-2deg) scaleY(.94)',filter:'brightness(1.25)'},{offset:.65,opacity:.85,transform:'scaleY(.035) scaleX(1.04)',filter:'brightness(2)'},{opacity:0,transform:'scaleY(.001) scaleX(.7)',filter:'brightness(1)'}],{duration:280,easing:'cubic-bezier(.4,0,.8,.2)',fill:'both'});const finish=()=>{if(complete)return;complete=true;clearTimeout(timer);clear();animation.cancel();frame.classList.add('cp-pre');done();};const timer=setTimeout(finish,320);animation.finished.then(finish).catch(()=>{});return ()=>{complete=true;clearTimeout(timer);clear();animation.cancel();frame.classList.remove('window-departing');};}
export function explorerExit(frame,{snapshot='',fps=60}={},done){
 if(calm()){done();return ()=>{};}
 const isCapri=document.documentElement.dataset.theme==='capri';
 const canvas=document.createElement('canvas');canvas.className='explorer-desync';canvas.setAttribute('aria-hidden','true');frame.append(canvas);
 if(isCapri){
  frame.classList.add('explorer-desync-running');
  let finished=false;
  const anim=frame.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(0.985)'}],{duration:180,easing:'cubic-bezier(0.16, 1, 0.3, 1)',fill:'both'});
  const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);anim.cancel();canvas.remove();frame.classList.remove('explorer-desync-running');frame.classList.add('cp-pre');done();};
  const timer=setTimeout(finish,200);
  anim.finished.then(finish).catch(()=>{});
  return ()=>{if(finished)return;finished=true;clearTimeout(timer);anim.cancel();canvas.remove();frame.classList.remove('explorer-desync-running');};
 }
 const ctx=canvas.getContext('2d'),width=frame.clientWidth,height=frame.clientHeight,dpr=devicePixelRatio||1;canvas.width=width*dpr;canvas.height=height*dpr;ctx.scale(dpr,dpr);
 const image=new Image();if(snapshot)image.src=snapshot;
 const begun=performance.now();let raf=0,last=-Infinity,finished=false;
 frame.classList.add('explorer-desync-running');const clearLightning=lightning(frame,false);
 function cleanup(){cancelAnimationFrame(raf);canvas.remove();clearLightning();frame.classList.remove('explorer-desync-running');}
 function tick(now){
  if(finished)return;const t=Math.min(1,(now-begun)/340);
  if(t>=1){finished=true;cleanup();frame.classList.add('cp-pre');done();return;}
  if(now-last<1000/fps-1){raf=requestAnimationFrame(tick);return;}last=now;ctx.clearRect(0,0,width,height);ctx.fillStyle='#10070d';ctx.fillRect(0,0,width,height);
  const strips=14,band=height/strips,phase=Math.floor(t*22);
  for(let i=0;i<strips;i++){
   const delay=(i*7%strips)/strips*.3,progress=Math.max(0,(t-delay)/(1-delay)),jump=Math.sin(i*13+phase*2.3)*(12+progress*80),lost=(i+phase)%6===0;
   ctx.save();ctx.globalAlpha=Math.max(0,1-progress**2);const y=i*band,collapse=progress>.55?(progress-.55)*height*.45:0;
   if(!lost&&image.complete&&image.naturalWidth)ctx.drawImage(image,0,y/height*image.height,image.width,band/height*image.height,jump,y+Math.sin(i)*collapse,width,band);
   else {ctx.fillStyle=i%2?'#521022':'#210c16';ctx.fillRect(jump,y+collapse,width,band-3);}
   ctx.fillStyle=i%3?'#e03b68':'#72b3b8';ctx.globalAlpha=.25*(1-t);ctx.fillRect(jump,y+band-2,width,1);ctx.restore();
  }
  ctx.font='12px monospace';ctx.fillStyle='#f16b96';ctx.fillText('SESSION DESYNC  //  '+Math.floor((1-t)*100).toString().padStart(2,'0')+'%',18,height-25);
  if(t>.65){ctx.fillStyle='#ff91b3';ctx.fillRect(width*.5-50*(1-t),height*.5,100*(1-t),2);}
  raf=requestAnimationFrame(tick);
 }
 raf=requestAnimationFrame(tick);return ()=>{finished=true;cleanup();};
}
export function settingsToPlayer(frame,done){
 if(calm()){done();return;}
 sfx.close();const packet=document.createElement('div');packet.className='player-transfer-packet';packet.textContent='ϟ';packet.setAttribute('aria-hidden','true');frame.append(packet);
 const duration=560,animation=frame.animate([{opacity:1,transform:'translate(0,0) scale(1)',filter:'none'},{offset:.35,opacity:.85,transform:'translate(-5px,2px) scale(.96)',filter:'brightness(1.2)'},{offset:.72,opacity:.5,transform:'translate(0,0) scale(.3)',filter:'brightness(1.4)'},{opacity:0,transform:'scale(.015)',filter:'brightness(1)'}],{duration,easing:'steps(24,end)',fill:'forwards'});
 frame.classList.add('player-handoff');let finished=false,timer;const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();packet.remove();frame.classList.remove('player-handoff');frame.classList.add('cp-pre');done();};
 animation.onfinish=finish;timer=setTimeout(finish,duration+50);return ()=>{if(finished)return;finished=true;clearTimeout(timer);animation.cancel();packet.remove();frame.classList.remove('player-handoff');};
}
export function electricExit(frame, done) {
 if (calm()) { done(); return ()=>{}; }
 const clear = lightning(frame, false);
 sfx.close();
 const animation = frame.animate([
  {opacity:1,transform:'none',filter:'none'},
  {offset:.3,opacity:1,transform:'scale(1.015)',filter:'brightness(1.55)'},
  {offset:.7,opacity:.8,transform:'scaleY(.04) scaleX(1.02)',filter:'brightness(2)'},
  {opacity:0,transform:'scaleY(.001) scaleX(.7)',filter:'none'}
 ],{duration:380,easing:'cubic-bezier(.4,0,.8,.2)',fill:'both'});
 let finished=false;
 const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);clear();animation.cancel();done();};
 const timer=setTimeout(finish,420);
 animation.finished.then(finish).catch(()=>{});
 return ()=>{if(finished)return;finished=true;clearTimeout(timer);clear();animation.cancel();};
}
