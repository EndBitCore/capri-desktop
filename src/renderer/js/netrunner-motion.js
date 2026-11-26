// Native compositor motion at 60; sample the same timelines at 30/24 without changing duration.
let rate=60, running=false, last=0;
const controlled=new Map();
export function setDeckFrameRate(value) {
 rate=value==='30'?30:value==='24'||value==='anime'?24:60;
 document.documentElement.dataset.uiFps=String(rate);
 if(rate===60) { for(const a of controlled.keys()) if(a.playState==='paused') a.play(); controlled.clear(); }
 if(!running) { running=true; requestAnimationFrame(tick); }
}
function tick(now) {
 if(rate===60) { running=false; return; }
 if(now-last>=1000/rate-.5) {
  last=now;
  for(const a of document.getAnimations()) {
   if(!controlled.has(a)&&a.playState==='running') { controlled.set(a,{at:now,time:Number(a.currentTime)||0}); a.pause(); }
  }
  for(const [a,start] of controlled) {
   if(a.playState==='idle'||a.playState==='finished') { controlled.delete(a); continue; }
   const end=a.effect?.getComputedTiming().endTime;
   const time=start.time+now-start.at;
   if(Number.isFinite(end)&&time>=end) { a.finish(); controlled.delete(a); }
   else a.currentTime=time;
  }
 }
 requestAnimationFrame(tick);
}
