import {createWindowExpansion} from './window-expand.mjs';
import * as cp from './cpfx.js';
import { applyTheme } from './themes.mjs';
import { setBrandGlitter } from './brand-glitter.js';
import {applyIcons} from './icons.js';
import {windowArrival,sharpExit,configureWindowEffects,transitionBetween} from './window-effects.mjs';
const host=window.desktopBrowser,$=id=>document.getElementById(id),frame=document.querySelector('.frame');
let closing=false,cancelEffect=null,layoutQueued=false,muted=false,surfaceReady=false,topPinned=localStorage.getItem('capri.topAuto')!=='1',sidePinned=localStorage.getItem('capri.sidePinned')==='1';
const sessionKey='capri.browser.session',managed=new URLSearchParams(location.search).has('managed');
let restoring=true;
$('browser-session').checked=localStorage.getItem('capri.restore')!=='0';
$('browser-session').onchange=()=>{
 const enabled=$('browser-session').checked;
 localStorage.setItem('capri.restore',enabled?'1':'0');
 if(!enabled)localStorage.removeItem(sessionKey);else action('state');
};
function rememberTabs(state){
 if(!state?.tabs||restoring||!$('browser-session').checked)return;
 const pages=state.tabs.filter(t=>{
   try { const u=new URL(t.url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password; }
   catch { return false; }
 });
 if(!pages.length)return;
 const json=JSON.stringify({urls:pages.map(t=>t.url),titles:pages.map(t=>t.title),active:Math.max(0,pages.findIndex(t=>t.id===state.activeTab))});
 if(localStorage.getItem(sessionKey)!==json)localStorage.setItem(sessionKey,json);
}
let bookmarks=[];try{bookmarks=JSON.parse(localStorage.getItem('capri-browser-bookmarks')||'[]');}catch{}
function syncMaximized(on){document.documentElement.classList.toggle('is-maximized',Boolean(on));const maxBtn=$('browser-maximize');if(maxBtn){maxBtn.title=on?'Восстановить':'Развернуть';maxBtn.setAttribute('aria-label',maxBtn.title);}}
function bindResizeHandles(){const queue=frameResize(bounds=>host.resize?.(bounds));for(const edge of document.querySelectorAll('.win-resize-edge[data-resize]')){const dir=edge.dataset.resize;let drag=null;edge.onpointerdown=e=>{if(e.button!==0||document.documentElement.classList.contains('is-maximized'))return;e.preventDefault();drag={dir,sx:e.screenX,sy:e.screenY,x:window.screenX,y:window.screenY,w:window.outerWidth,h:window.outerHeight};edge.setPointerCapture(e.pointerId);};edge.onpointermove=e=>{if(!drag)return;const dx=e.screenX-drag.sx,dy=e.screenY-drag.sy;let{x,y,w,h}=drag;if(drag.dir.includes('e'))w=Math.max(680,drag.w+dx);if(drag.dir.includes('s'))h=Math.max(480,drag.h+dy);if(drag.dir.includes('w')){const nw=Math.max(680,drag.w-dx);x=drag.x+(drag.w-nw);w=nw;}if(drag.dir.includes('n')){const nh=Math.max(480,drag.h-dy);y=drag.y+(drag.h-nh);h=nh;}queue.push({x,y,width:w,height:h});};edge.onpointerup=edge.onpointercancel=edge.onlostpointercapture=()=>{queue.finish();drag=null;};}}
async function configure(){const settings=await host.settings();applyTheme(settings.theme);setBrandGlitter(document.querySelector('.browser-title-capri'),settings.theme==='capri' && settings.glitterEnabled!==false ? Math.min(2,Math.max(0,(settings.glitterAmount??100)/100)) : 0);syncMaximized(settings.maximized);cp.setMotion(settings.motion);cp.setFps(settings.fps);configureWindowEffects(settings);$('browser-mini-player').checked=settings.browserMiniPlayer!==false;$('browser-web-always').checked=settings.webAlways===true;$('browser-only-search').checked=settings.browserOnlySearch===true;layout();}
function settingsMenu(open,restoreFocus=false){const menu=$('browser-settings-menu'),toggle=$('browser-settings-toggle');if(menu.hidden===!open)return;menu.hidden=!open;frame.classList.toggle('settings-open',open);toggle.setAttribute('aria-expanded',String(open));if(open)topPanel.open();layout();if(!open&&restoreFocus)toggle.focus();}
$('browser-open-player').onclick=()=>{settingsMenu(false);action('player');};
$('browser-settings-toggle').onclick=()=>settingsMenu($('browser-settings-menu').hidden);
$('browser-settings-close').onclick=()=>settingsMenu(false,true);
for(const [id,key] of [['browser-web-always','webAlways'],['browser-only-search','browserOnlySearch'],['browser-mini-player','browserMiniPlayer']])$(id).onchange=async()=>{const input=$(id),value=input.checked;input.disabled=true;try{await host.preference(key,value);$('browser-preference-status').textContent='';}catch(error){input.checked=!value;$('browser-preference-status').textContent=error.message;}finally{input.disabled=false;}};
document.addEventListener('pointerdown',event=>{if(!$('browser-settings-menu').hidden&&!event.target.closest?.('#browser-settings-menu,#browser-settings-toggle'))settingsMenu(false);},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('browser-settings-menu').hidden){event.preventDefault();event.stopPropagation();settingsMenu(false,true);}});
window.addEventListener('blur',()=>{if(!$('browser-settings-menu').hidden)settingsMenu(false);});
let lastLayout = '';
let layoutFrame = 0;
function layout(immediate=false){
 if(immediate!==true){
  if(layoutQueued)return;
  layoutQueued=true;
  layoutFrame=requestAnimationFrame(()=>layout(true));
  return;
 }
 cancelAnimationFrame(layoutFrame);
 {
  layoutQueued=false;
  const fr=frame.getBoundingClientRect(),ar=$('browser-area').getBoundingClientRect();
  // WebContentsView sits above HTML and ignores the frame's CSS clip-path.
  const safe=parseInt(getComputedStyle(frame).getPropertyValue('--page-safe'),10)||0;
  const reveal=Math.max($('side-reveal').offsetWidth, $('top-reveal').offsetHeight, safe, 6);
  const x=Math.round(Math.max(fr.left+reveal,$('side-panel').getBoundingClientRect().right));
  const y=Math.round(Math.max(fr.top+reveal,$('top-panel').getBoundingClientRect().bottom));
  const rect={x,y,width:Math.max(1,Math.round(ar.right)-x),height:Math.max(1,Math.round(ar.bottom)-y)};
  const side=sidePinned?$('side-panel').offsetWidth:reveal,top=topPinned?$('top-panel').offsetHeight:reveal;
  const viewport={x:Math.round(fr.left+frame.clientLeft+side),y:Math.round(fr.top+frame.clientTop+top),
    width:Math.max(1,frame.clientWidth-side-safe),height:Math.max(1,frame.clientHeight-top-safe)};
  const next={visible:!closing&&surfaceReady,rect,viewport};
  const key=JSON.stringify(next);
  if(lastLayout===key)return;
  lastLayout=key;
  host.action('layout',next).catch(error=>{lastLayout='';$('browser-status').textContent=error.message;});
 }
}
// Keep pinned or focused panels open; auto-hide only when unpinned.
function setupPanel(name){
 const panel=$(name+'-panel'),reveal=$(name+'-reveal');let timer;
 let animation=0;
 const syncClip=()=>{
   cancelAnimationFrame(animation);
   const until=performance.now()+280;
   const update=()=>{layout(true);if(performance.now()<until)animation=requestAnimationFrame(update);};
   animation=requestAnimationFrame(update);
 };
 panel.addEventListener('transitionrun',e=>{if(e.target===panel&&e.propertyName==='transform')syncClip();});
 panel.addEventListener('transitionend',layout);
 const open=()=>{clearTimeout(timer);frame.classList.add(name+'-open');panel.inert=false;reveal.setAttribute('aria-expanded','true');if(name==='side')$('tabs-toggle')?.setAttribute('aria-expanded','true');layout();};
 const hide=(immediate=false)=>{clearTimeout(timer);const run=()=>{if(name==='top'&&(topPinned||!$('browser-settings-menu').hidden))return;if(name==='side'&&sidePinned)return;if(!immediate&&(panel.matches(':hover')||(panel.contains(document.activeElement)&&document.activeElement.matches('input,:focus-visible'))))return;frame.classList.remove(name+'-open');if(name==='top')settingsMenu(false);panel.inert=true;reveal.setAttribute('aria-expanded','false');if(name==='side')$('tabs-toggle')?.setAttribute('aria-expanded','false');layout();};if(immediate)run();else timer=setTimeout(run,420);};
 reveal.onmouseenter=open;reveal.onmouseleave=()=>hide(false);reveal.onclick=()=>{open();panel.querySelector('input,button')?.focus();};reveal.onfocus=open;
 panel.onmouseenter=open;panel.onmouseleave=()=>hide(false);panel.addEventListener('focusin',open);panel.addEventListener('focusout',()=>hide(false));panel.inert=true;
 return {open,hide};
}
const topPanel=setupPanel('top'),sidePanel=setupPanel('side');
if(topPinned)topPanel.open();
if(sidePinned){sidePanel.open();$('tabs-toggle').setAttribute('aria-pressed','true');}
host.onNearEdge?.(edge=>{
 if (closing || frame.classList.contains(edge+'-open')) return;
 const panel=edge==='side'?sidePanel:topPanel;
 panel.open();
 panel.hide(false);
});
for(const edge of ['side','top']){
 const reveal=$(edge+'-reveal'),panel=edge==='side'?sidePanel:topPanel;
 reveal.onpointerdown=e=>{
  if(e.button!==0)return;
  reveal.setPointerCapture(e.pointerId);
  const axis=edge==='side'?'clientX':'clientY',start=e[axis];
  reveal.onpointermove=m=>{if(m[axis]-start>4)panel.open();};
  reveal.onpointerup=reveal.onpointercancel=()=>{reveal.onpointermove=null;};
 };
}
new ResizeObserver(()=>requestAnimationFrame(()=>{const height=$('top-panel').offsetHeight+'px';if(frame.style.getPropertyValue('--top-height')!==height)frame.style.setProperty('--top-height',height);layout();})).observe($('top-panel'));
$('tabs-toggle').onclick=()=>{sidePinned=!sidePinned;localStorage.setItem('capri.sidePinned',sidePinned?'1':'0');$('tabs-toggle').setAttribute('aria-pressed',String(sidePinned));if(sidePinned)sidePanel.open();else sidePanel.hide(true);};
$('browser-autohide-bar').checked=!topPinned;
$('browser-autohide-bar').onchange=()=>{topPinned=!$('browser-autohide-bar').checked;localStorage.setItem('capri.topAuto',topPinned?'0':'1');layout();if(!topPinned&&!$('top-panel').matches(':hover'))topPanel.hide(false);else if(topPinned)topPanel.open();};
$('tab-new').textContent='+ Новая вкладка';
function setMuteLabel(isMuted){const label=$('mute').querySelector('.brw-btn-label');if(label)label.textContent=isMuted?'Без звука':'Звук';else $('mute').textContent=isMuted?'Без звука':'Звук';}
let tabSignature='';function drawTabs(state){if(!state.tabs)return;const signature=JSON.stringify([state.activeTab,state.tabs]);if(signature===tabSignature)return;tabSignature=signature;const countText=String(state.tabs.length).padStart(2,'0');if($('tab-count'))$('tab-count').textContent=countText;if($('nav-tab-count'))$('nav-tab-count').textContent=String(state.tabs.length);$('tab-list').replaceChildren(...state.tabs.map(tab=>{const row=document.createElement('div');row.className='browser-tab'+(tab.id===state.activeTab?' active':'');row.setAttribute('role','tab');row.setAttribute('aria-selected',String(tab.id===state.activeTab));row.onauxclick=e=>{if(e.button===1){e.preventDefault();action('tab-close',{id:tab.id});}};const open=document.createElement('button');open.type='button';open.className='browser-tab-title';const ico=document.createElementNS('http://www.w3.org/2000/svg','svg');ico.setAttribute('viewBox','0 0 24 24');ico.setAttribute('width','13');ico.setAttribute('height','13');ico.setAttribute('fill','none');ico.setAttribute('stroke','currentColor');ico.setAttribute('stroke-width','2.2');ico.setAttribute('aria-hidden','true');ico.classList.add('brw-tab-ico');ico.innerHTML=tab.audible?'<path d="M3 9H7L13 4V20L7 15H3Z M17 8Q21 12 17 16"/>':'<path d="M4 4H20V20H4Z M4 9H20"/>';const titleSpan=document.createElement('span');titleSpan.className='brw-tab-label';titleSpan.textContent=(tab.detached?'↗ ':'')+(tab.audible?'♫ ':'')+tab.title;open.append(ico,titleSpan);open.title=tab.url||tab.title;open.onclick=()=>{transitionBetween(frame,open,$('browser-area'));action('tab-select',{id:tab.id});};const close=document.createElement('button');close.type='button';close.className='browser-tab-close';close.textContent='×';close.setAttribute('aria-label','Закрыть вкладку '+tab.title);close.onclick=()=>{transitionBetween(frame,close,$('tab-new'));action('tab-close',{id:tab.id});};open.onpointerdown=e=>{
 if(e.button!==0||tab.detached)return;
 const x=e.clientX,y=e.clientY;
 let pulled=false;
 open.setPointerCapture(e.pointerId);
 open.onpointermove=m=>{
  const dx=m.clientX-x,dy=m.clientY-y;
  pulled=Math.abs(dx)>55||m.clientX<0||m.clientY<0||m.clientY>innerHeight;
  row.style.transform='translate('+Math.max(-25,Math.min(dx,75))+'px,'+dy+'px) scale('+(pulled?.94:1)+')';
  row.classList.toggle('pulled',pulled);
 };
 const end=m=>{
  open.onpointermove=open.onpointerup=open.onpointercancel=null;
  row.style.transform='';row.classList.remove('pulled');
  if(m.type==='pointerup'&&pulled){open.onclick=null;action('tab-detach',{id:tab.id});}
 };
 open.onpointerup=open.onpointercancel=end;
};
 open.oncontextmenu=e=>{e.preventDefault();action(tab.detached?'tab-select':'tab-detach',{id:tab.id});};
 open.title+=' · ПКМ — '+(tab.detached?'вернуть':'отделить');
 row.append(open,close);return row;}));}
async function action(name,input){try{const state=await host.action(name,input);rememberTabs(state);drawTabs(state);if(state.tabs&&document.activeElement!==$('address'))$('address').value=state.url==='about:blank'?'':state.url||'';if(state.zoom)$('zoom-value').textContent=state.zoom+'%';if(state.tabs){$('back').disabled=!state.canGoBack;$('forward').disabled=!state.canGoForward;$('bookmark').setAttribute('aria-pressed',String(bookmarks.some(site=>site.url===state.url)));muted=Boolean(state.muted);$('mute').setAttribute('aria-pressed',String(muted));setMuteLabel(muted);$('browser-progress')?.classList.toggle('is-loading',Boolean(state.loading));$('reload')?.classList.toggle('is-loading',Boolean(state.loading));if($('browser-page-title'))$('browser-page-title').textContent=state.title||state.url||'Новая вкладка';}$('browser-status').textContent=state.title||state.url||'Браузер Capri';if(state.downloads)$('download-folder').textContent='Загрузки: '+state.downloads;return state;}catch(error){$('browser-status').textContent=error.message;}}
function drawBookmarks(){$('bookmarks').replaceChildren(...bookmarks.map(site=>{const b=document.createElement('button');b.textContent=site.title;b.title=site.url+' · ПКМ чтобы удалить';b.onclick=()=>{action('navigate',{url:site.url});};b.oncontextmenu=e=>{e.preventDefault();bookmarks=bookmarks.filter(item=>item.url!==site.url);localStorage.setItem('capri-browser-bookmarks',JSON.stringify(bookmarks));drawBookmarks();};return b;}));layout();}
$('browser-navigation').onsubmit=e=>{e.preventDefault();const url=$('address').value;$('address').blur();action('navigate',{url});};
$('address').onfocus=()=>$('address').select();
$('zoom-out').onclick=async()=>{const state=await action('state');if(state)action('zoom',{percent:Math.max(50,state.zoom-10)});};$('zoom-in').onclick=async()=>{const state=await action('state');if(state)action('zoom',{percent:Math.min(200,state.zoom+10)});};$('zoom-value').onclick=()=>action('zoom',{percent:100});
for(const name of ['back','forward','reload'])$(name).onclick=()=>action(name);
$('mute').onclick=async()=>{const next=!muted;await action('mute',{muted:next});muted=next;$('mute').setAttribute('aria-pressed',String(muted));setMuteLabel(muted);};
$('tab-new').onclick=()=>{transitionBetween(frame,$('tab-new'),$('browser-area'));action('tab-new');};host.onTabsChanged(()=>action('state'));
$('home').onclick=()=>action('navigate',{url:'https://www.google.com/'});$('downloads').onclick=()=>action('downloads');
$('player').onclick=()=>action('player');
$('bookmark').onclick=async()=>{const state=await action('state');if(!state?.url||state.url==='about:blank')return;const exists=bookmarks.some(site=>site.url===state.url);if(exists)bookmarks=bookmarks.filter(site=>site.url!==state.url);else bookmarks.push({title:state.title||state.url,url:state.url});localStorage.setItem('capri-browser-bookmarks',JSON.stringify(bookmarks));$('bookmark').setAttribute('aria-pressed',String(!exists));drawBookmarks();};
async function close(){if(closing)return;closing=true;const handoff=await action('prepare-suspend');await host.prepareExit?.().catch(()=>{});if(!closing)return;action('suspend',{defer:true});cancelEffect=sharpExit(frame,()=>host.window('close'),{electric:!handoff?.handoff});}
const toggleWorkspace=createWindowExpansion({frame,plan:()=>host.planWorkspace(),commit:()=>host.expandWorkspace(),
 reduced:()=>cp.calm(),
 before:async()=>{lastLayout='';surfaceReady=false;await host.action('layout',{visible:false});},
 onLayout:result=>{syncMaximized(result.expanded);document.body.classList.toggle('workspace-expanded',result.expanded);},
 after:()=>{surfaceReady=!closing;layout();}
});
$('browser-close').onclick=close;$('browser-minimize').onclick=()=>host.window('minimize');$('browser-maximize').onclick=toggleWorkspace;
import {installMiddleWindowDrag,frameResize} from './middle-window-drag.mjs';
installMiddleWindowDrag({move:p=>host.resize({x:p.startX+p.screenX-p.originX,y:p.startY+p.screenY-p.originY,width:outerWidth,height:outerHeight})},'.browser-title-capri',false);
document.querySelector('.desktop-titlebar').ondblclick=e=>{if(e.button===0&&!e.target.closest('button')){e.preventDefault();toggleWorkspace();}};
document.addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();if(!e.repeat)toggleWorkspace();}});
host.onToggleExpand?.(toggleWorkspace);
host.onMaximized(on=>{syncMaximized(on);layout();});
// The native view and the HTML shell repaint independently after minimize.
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&!closing){lastLayout='';layout();}
});
async function prepareBrowserSurface() {
  await action('resume');
  const until = performance.now() + 850;
  while (!closing && !document.hidden && performance.now() < until) {
    if (!(await host.action('state'))?.loading) break;
    await new Promise(resolve=>setTimeout(resolve,80));
  }
}
host.onVisible(()=>{
  lastLayout='';
  cancelEffect?.();
  closing=false;
  surfaceReady=false;
  layout();
  const ready=prepareBrowserSurface().catch(()=>{});
  cancelEffect=windowArrival(frame,{ready,onReady:()=>{
    if(!closing){surfaceReady=true;layout();}
  }});
});
host.onShut(close);host.onChanged(configure);
document.addEventListener('keydown',e=>{if(e.ctrlKey&&['+','=','-','0'].includes(e.key)){e.preventDefault();action('state').then(s=>s&&action('zoom',{percent:e.key==='0'?100:Math.max(50,Math.min(200,s.zoom+(e.key==='-'?-10:10)))}));}if(e.ctrlKey&&e.key.toLowerCase()==='l'){e.preventDefault();topPanel.open();$('address').focus();$('address').select();}if(e.ctrlKey&&e.key.toLowerCase()==='t'){e.preventDefault();action('tab-new').then(()=>{topPanel.open();$('address').focus();$('address').select();});}if(e.ctrlKey&&e.key.toLowerCase()==='w'){e.preventDefault();action('state').then(s=>s&&action('tab-close',{id:s.activeTab}));}if(e.ctrlKey&&e.key.toLowerCase()==='j'){e.preventDefault();action('downloads');}if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();action(e.key==='ArrowLeft'?'back':'forward');}if(e.ctrlKey&&e.key.toLowerCase()==='d'){e.preventDefault();$('bookmark').click();}if(e.ctrlKey&&e.key==='Tab'){e.preventDefault();action('state').then(s=>{if(!s?.tabs?.length)return;const index=s.tabs.findIndex(t=>t.id===s.activeTab);action('tab-select',{id:s.tabs[(index+(e.shiftKey?-1:1)+s.tabs.length)%s.tabs.length].id});});}if(e.key==='F5'||(e.ctrlKey&&e.key.toLowerCase()==='r')){e.preventDefault();action('reload');}});
host.onShortcut(input=>{const keys={arrowleft:'ArrowLeft',arrowright:'ArrowRight',f5:'F5',f11:'F11',tab:'Tab'};document.dispatchEvent(new KeyboardEvent('keydown',{key:keys[input.key]||input.key,ctrlKey:input.control,altKey:input.alt,shiftKey:input.shift,cancelable:true}));});
cp.install(frame);applyIcons();bindResizeHandles();await configure();drawBookmarks();let initial=await action('state'),restored=false;
const requested=new URLSearchParams(location.search).get('url');
if($('browser-session').checked&&(!initial?.url||initial.url==='about:blank')){
 try {
   const saved=JSON.parse(localStorage.getItem(sessionKey));
   if(saved?.urls?.length){
     if(requested){
       // A managed navigation will fill the initial view. Keep the saved tabs alongside it.
       const index=saved.urls.indexOf(requested);
       if(index<0)saved.urls.push(requested);
       saved.active=index<0?saved.urls.length-1:index;
     }
     initial=await action('restore-session',{...saved,managed:managed&&Boolean(requested)});
     restored=!!initial;
   }
 } catch {}
}
restoring=false;
rememberTabs(initial);
host.window('ready');
if(!restored&&!managed&&(!initial?.url||initial.url==='about:blank'))action('navigate',{url:requested||'https://www.google.com/'});
new ResizeObserver(layout).observe($('browser-area'));window.addEventListener('resize',layout);setInterval(()=>{if(!closing&&!document.hidden)action('state');},1500);
