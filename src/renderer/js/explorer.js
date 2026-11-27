import * as cp from './cpfx.js';
import { applyTheme } from './themes.mjs';
import {explorerExit,windowArrival,configureWindowEffects} from './window-effects.mjs';
import {applyIcons} from './icons.js';
import {mountExplorer} from './explorer-ui.mjs';
const host=window.explorer,frame=document.querySelector('.frame');
let fps=60;
async function configure(){const settings=await host.state();applyTheme(settings.theme);fps=cp.fpsValue(settings.fps);cp.setMotion(settings.motion);cp.setFps(settings.fps||'60');configureWindowEffects(settings);}
let closing=false,cancelExit=null,closeVersion=0;
const close=async()=>{if(closing)return;closing=true;const version=++closeVersion;let snapshot='';if(!cp.calm())try{snapshot=await Promise.race([host.captureExit(),new Promise(resolve=>setTimeout(()=>resolve(''),200))]);}catch{}if(version!==closeVersion)return;cancelExit=explorerExit(frame,{snapshot,fps},()=>host.window('close'));};
cp.install(frame);applyIcons();await configure();mountExplorer(document.querySelector('#explorer-root'),host,{effect:cp.strikeElement});
document.querySelector('#explorer-close').onclick=close;document.querySelector('#explorer-minimize').onclick=()=>host.window('minimize');document.querySelector('#explorer-maximize').onclick=()=>host.window('maximize');document.querySelector('.explorer-titlebar').ondblclick=e=>{if(!e.target.closest('button'))host.window('maximize');};
host.onVisible(()=>{++closeVersion;cancelExit?.();closing=false;cancelExit=windowArrival(frame,{sound:false});});host.onShut(close);host.onChanged(()=>configure().catch(console.error));host.window('ready');
