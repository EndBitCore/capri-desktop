import * as cp from './cpfx.js';
import { applyTheme } from './themes.mjs';
import {explorerExit,windowArrival,configureWindowEffects} from './window-effects.mjs';
import {applyIcons} from './icons.js';
import {mountExplorer} from './explorer-ui.mjs';
const host=window.explorer,frame=document.querySelector('.frame');
let fps=60;
function syncMaximized(on){document.documentElement.classList.toggle('is-maximized',Boolean(on));const maxBtn=document.querySelector('#explorer-maximize');if(maxBtn){maxBtn.title=on?'Восстановить':'Развернуть';maxBtn.setAttribute('aria-label',maxBtn.title);}}
function bindResizeHandles(sendResize){for(const edge of document.querySelectorAll('.win-resize-edge[data-resize]')){const dir=edge.dataset.resize;let drag=null;edge.onpointerdown=e=>{if(e.button!==0||document.documentElement.classList.contains('is-maximized'))return;e.preventDefault();drag={dir,sx:e.screenX,sy:e.screenY,x:window.screenX,y:window.screenY,w:window.outerWidth,h:window.outerHeight};edge.setPointerCapture(e.pointerId);};edge.onpointermove=e=>{if(!drag)return;const dx=e.screenX-drag.sx,dy=e.screenY-drag.sy;let{x,y,w,h}=drag;if(drag.dir.includes('e'))w=Math.max(680,drag.w+dx);if(drag.dir.includes('s'))h=Math.max(480,drag.h+dy);if(drag.dir.includes('w')){const nw=Math.max(680,drag.w-dx);x=drag.x+(drag.w-nw);w=nw;}if(drag.dir.includes('n')){const nh=Math.max(480,drag.h-dy);y=drag.y+(drag.h-nh);h=nh;}sendResize?.({x,y,width:w,height:h});};edge.onpointerup=edge.onpointercancel=()=>{drag=null;};}}
async function configure(){const settings=await host.state();applyTheme(settings.theme);syncMaximized(settings.maximized);fps=cp.fpsValue(settings.fps);cp.setMotion(settings.motion);cp.setFps(settings.fps||'60');configureWindowEffects(settings);}
let closing=false,cancelExit=null,closeVersion=0;
const close=async()=>{if(closing)return;closing=true;const version=++closeVersion;let snapshot='';if(!cp.calm())try{snapshot=await Promise.race([host.captureExit(),new Promise(resolve=>setTimeout(()=>resolve(''),200))]);}catch{}if(version!==closeVersion)return;cancelExit=explorerExit(frame,{snapshot,fps},()=>host.window('close'));};
cp.install(frame);applyIcons();await configure();bindResizeHandles(host.resize);mountExplorer(document.querySelector('#explorer-root'),host);
document.querySelector('#explorer-close').onclick=close;document.querySelector('#explorer-minimize').onclick=()=>host.window('minimize');document.querySelector('#explorer-maximize').onclick=()=>host.window('maximize');document.querySelector('.explorer-titlebar').ondblclick=e=>{if(!e.target.closest('button'))host.window('maximize');};
host.onMaximized?.(syncMaximized);host.onVisible(()=>{++closeVersion;cancelExit?.();closing=false;cancelExit=windowArrival(frame,{sound:false});});host.onShut(close);host.onChanged(()=>configure().catch(console.error));host.window('ready');
