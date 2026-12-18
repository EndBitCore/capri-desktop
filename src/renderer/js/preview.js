import {windowArrival,configureWindowEffects,sharpExit} from './window-effects.mjs';
import { applyTheme } from './themes.mjs';
import * as cp from './cpfx.js';
import {bytes} from './file-workspace.mjs';
const host=window.preview,$=id=>document.getElementById(id),frame=document.querySelector('.frame');let closing=false;
function node(tag,text){const e=document.createElement(tag);if(text)e.textContent=text;return e;}
function releaseMedia(){
 const media=$('content').querySelector('video,audio');
 if(!media)return;
 media.onerror=null;
 media.pause();
 media.removeAttribute('src');
 media.load();
}
window.addEventListener('pagehide',releaseMedia);
async function render(){releaseMedia();const state=await host.state();applyTheme(state.theme);configureWindowEffects(state);cp.setMotion(state.motion);cp.setFps(state.fps||'60');$('name').textContent=state.name;$('info').textContent=bytes(state.size)+' · '+state.file;$('content').replaceChildren();
 if(state.kind==='text'){$('content').append(node('pre',state.text));$('status').textContent=state.truncated?'Показаны первые 256 КБ · Пробел / Esc — закрыть':'ПРОБЕЛ / ESC — ЗАКРЫТЬ · ← → — ДРУГОЙ ФАЙЛ';}
 else if(['image','audio','video','pdf'].includes(state.kind)){const media=node(state.kind==='image'?'img':state.kind==='pdf'?'iframe':state.kind);media.src=state.url;if(state.kind==='image')media.alt=state.name;else if(state.kind==='pdf')media.title=state.name;else{media.controls=true;media.autoplay=false;media.preload='metadata';}media.onerror=()=>{$('status').textContent='Не удалось декодировать этот формат. Используйте «Открыть в приложении».';};$('content').append(media);}
 else if(state.kind==='folder'){const list=node('ul');for(const item of state.items)list.append(node('li',(item.dir?'▰ ':'▤ ')+item.name));$('content').append(node('h2','Папка · '+state.count+' объектов'),list);if(state.count>state.items.length)$('status').textContent='Первые '+state.items.length+' объектов. Полный список — в проводнике.';}
 else $('content').append(node('div','Для этого формата встроенный просмотр недоступен. Файл можно открыть в его приложении.'));
}
const close=()=>{if(closing)return;closing=true;releaseMedia();sharpExit(frame,()=>host.window('close'),{sound:false});};
$('close').onclick=close;$('open').onclick=async()=>{const result=await host.open();if(!result.ok)$('status').textContent=result.error;};
document.addEventListener('keydown',event=>{if(event.key==='Escape'||event.code==='Space'&&!event.target.matches?.('audio,video,input,button')){event.preventDefault();close();}if(['ArrowLeft','ArrowRight'].includes(event.key)&&!event.target.closest?.('audio,video,iframe,input')){event.preventDefault();host.step?.(event.key==='ArrowRight'?1:-1);}});
cp.install(frame);await render();host.onVisible(()=>{closing=false;windowArrival(frame,{sound:false});});host.onShut(close);host.onChanged(async()=>{closing=false;await render();windowArrival(frame,{sound:false});});host.onSettings(async()=>{const state=await host.state();applyTheme(state.theme);configureWindowEffects(state);cp.setMotion(state.motion);cp.setFps(state.fps||'60');});host.window('ready');
