const active = new WeakMap();
// Settings and companion share the same interruptible transition.
export async function surfaceMotion(el, show) {
 const previous=active.get(el);
 const opacity=previous?getComputedStyle(el).opacity:(show?0:1);
 previous?.cancel();
 const root=document.documentElement;
 if(root.dataset.nrQuiet==='true'||root.dataset.motion==='reduced'||matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
 const motion=el.animate([{opacity,scale:show?'.98':'1'},{opacity:show?1:0,scale:show?'1':'.98'}],{duration:show?260:200,easing:'cubic-bezier(.2,.7,.2,1)',fill:'both'});
 active.set(el,motion);
 try {await motion.finished; if(active.get(el)!==motion)return false;active.delete(el);motion.cancel();return true;} catch {return false;}
}
