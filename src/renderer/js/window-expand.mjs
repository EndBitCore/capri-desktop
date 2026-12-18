// Resize the native window once and reveal its live content at its natural size.
export function expansionTransform(from, to) {
 return `translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.width/to.width},${from.height/to.height})`;
}
function resizeFrame(from,to) {
 return {
  transform:`translate(${from.x-to.x}px,${from.y-to.y}px)`,
  maskImage:'linear-gradient(#000,#000)',
  maskRepeat:'no-repeat',
  maskPosition:'top left',
  maskSize:`${Math.min(100,from.width/to.width*100)}% ${Math.min(100,from.height/to.height*100)}%`
 };
}
export function createWindowExpansion({frame,plan,commit,duration=320,reduced=()=>false,onLayout=()=>{},before=()=>{},after=()=>{},onError=console.error}) {
 let busy=false;
 const viewport=frame.ownerDocument?.defaultView;
 const layers=[frame];
 const backing=frame.ownerDocument?.querySelector('body > .capri-window-offset');
 if(backing)layers.push(backing);
 function motion(frames){
  const options={duration,easing:'cubic-bezier(.16,1,.3,1)',fill:'both'};
  const animations=layers.map(layer=>layer.animate(frames,options));
  for(const animation of animations)animation.id='capri-window-expand';
  return {
   cancel:()=>animations.forEach(animation=>animation.cancel()),
   finished:animations[0].finished.catch(()=>{})
  };
 }
 async function finish(animation){
  let timer;
  try {await Promise.race([animation.finished,new Promise(resolve=>timer=setTimeout(resolve,duration+100))]);}
  finally {clearTimeout(timer);}
 }
 return async function toggle(request){
  if(busy)return;busy=true;let animation;
  try{
   await before();
   const target=await plan(request);if(!target)return;
   document.body.classList.add('workspace-transitioning');
   if(reduced()) {const result=await commit(request);if(result)onLayout(result);return;}
   if(target.expanded){
    // Resize may arrive before the IPC reply. Start on that first frame so
    // neither the newly sized content nor its backing flashes at full size.
    const start=()=>{
      if(!animation)animation=motion([resizeFrame(target.from,target.to),resizeFrame(target.to,target.to)]);
    };
    viewport?.addEventListener('resize',start,{once:true});
    try{
      const result=await commit(request);
      if(!result)return;
      onLayout(result);
      start();
      await finish(animation);
    }finally{viewport?.removeEventListener('resize',start);}
   }else{
    animation=motion([resizeFrame(target.from,target.from),resizeFrame(target.to,target.from)]);
    await finish(animation);
    const reset=()=>{animation?.cancel();animation=null;};
    viewport?.addEventListener('resize',reset,{once:true});
    try{
      const result=await commit(request);
      reset();
      if(result)onLayout(result);
    }finally{viewport?.removeEventListener('resize',reset);}
   }
  }catch(error){onError(error);}
  finally{animation?.cancel();document.body.classList.remove('workspace-transitioning');busy=false;after();document.dispatchEvent(new Event('capri:workspace-transition-end'));}
 };
}
