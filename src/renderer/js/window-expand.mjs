// Resize the native window once. Only compositor transforms run during the transition.
export function expansionTransform(from, to) {
 return `translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.width/to.width},${from.height/to.height})`;
}
export function createWindowExpansion({frame,plan,commit,reduced=()=>false,onLayout=()=>{},before=()=>{},after=()=>{},onError=console.error}) {
 let busy=false;
 async function animate(frames) {
  const animation=frame.animate(frames,{duration:320,easing:'cubic-bezier(.22,.8,.22,1)',fill:'both'});
  animation.id='capri-window-expand';
  let timer;
  try { await Promise.race([animation.finished.catch(()=>{}),new Promise(resolve=>timer=setTimeout(resolve,420))]); }
  finally {clearTimeout(timer);}
  return animation;
 }
 return async function toggle(request){
  if(busy)return;busy=true;let animation;
  try{
   await before();
   const target=await plan(request);if(!target)return;
   document.body.classList.add('workspace-transitioning');
   if(reduced()) {const result=await commit(request);if(result)onLayout(result);return;}
   if(target.expanded){
    const result=await commit(request);if(!result)return;onLayout(result);
    animation=await animate([{transform:result.transform??expansionTransform(result.from,result.to)},{transform:'none'}]);
   }else{
    animation=await animate([{transform:'none'},{transform:target.transform??expansionTransform(target.to,target.from)}]);
    // Windows can deliver resize before the IPC promise resolves. Release the
    // fullscreen transform before the first paint at compact dimensions.
    const viewport=frame.ownerDocument?.defaultView;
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
