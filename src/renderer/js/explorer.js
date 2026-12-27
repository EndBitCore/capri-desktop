import { tr, localizePage } from './tool-ui-i18n.mjs';
localizePage();
import * as cp from './cpfx.js';
import { applyTheme } from './themes.mjs';
import {sharpExit,windowArrival,configureWindowEffects} from './window-effects.mjs';
import {applyIcons} from './icons.js';
import {mountExplorer} from './explorer-ui.mjs';
const host=window.explorer,frame=document.querySelector('.frame');
function syncMaximized(on){document.documentElement.classList.toggle('is-maximized',Boolean(on));const maxBtn=document.querySelector('#explorer-maximize');if(maxBtn){maxBtn.title=on?tr('Восстановить'):tr('Развернуть');maxBtn.setAttribute('aria-label',maxBtn.title);}}
function bindResizeHandles(sendResize){for(const edge of document.querySelectorAll('.win-resize-edge[data-resize]')){const dir=edge.dataset.resize;let drag=null;edge.onpointerdown=e=>{if(e.button!==0||document.documentElement.classList.contains('is-maximized'))return;e.preventDefault();drag={dir,sx:e.screenX,sy:e.screenY,x:window.screenX,y:window.screenY,w:window.outerWidth,h:window.outerHeight};edge.setPointerCapture(e.pointerId);};edge.onpointermove=e=>{if(!drag)return;const dx=e.screenX-drag.sx,dy=e.screenY-drag.sy;let{x,y,w,h}=drag;if(drag.dir.includes('e'))w=Math.max(680,drag.w+dx);if(drag.dir.includes('s'))h=Math.max(480,drag.h+dy);if(drag.dir.includes('w')){const nw=Math.max(680,drag.w-dx);x=drag.x+(drag.w-nw);w=nw;}if(drag.dir.includes('n')){const nh=Math.max(480,drag.h-dy);y=drag.y+(drag.h-nh);h=nh;}sendResize?.({x,y,width:w,height:h});};edge.onpointerup=edge.onpointercancel=()=>{drag=null;};}}
async function configure(){const settings=await host.state();applyTheme(settings.theme);syncMaximized(settings.maximized);cp.setMotion(settings.motion);cp.setFps(settings.fps||'60');configureWindowEffects(settings);}
let closing = false, cancelExit = null;
const close = () => {
  if (closing) return;
  closing = true;
  cancelExit = sharpExit(frame, () => host.window('close'), {sound:false});
};
cp.install(frame);applyIcons();await configure();bindResizeHandles(host.resize);mountExplorer(document.querySelector('#explorer-root'),host);
document.querySelector('#explorer-close').onclick=close;document.querySelector('#explorer-minimize').onclick=()=>host.window('minimize');document.querySelector('#explorer-maximize').onclick=()=>host.window('maximize');document.querySelector('.explorer-titlebar').ondblclick=e=>{if(!e.target.closest('button'))host.window('maximize');};
host.onMaximized?.(syncMaximized);host.onVisible(()=>{cancelExit?.();closing=false;cancelExit=windowArrival(frame,{sound:false});});host.onShut(close);host.onChanged(()=>configure().catch(console.error));host.window('ready');
