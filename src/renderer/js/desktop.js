import { workspaceText as tx, localizeWorkspaceMarkup } from './workspace-language.mjs';
import {acceptVaultDrop,storeDrop} from './vault-drop.mjs';
import {createWindowExpansion,syncResizeFrames} from './window-expand.mjs';
import { inventoryControls } from './inventory-controls.mjs';
import { mountInventoryView } from './inventory-view.mjs';
import { fixTextLocally } from './textfix-local.mjs';
import {mountTasksWidget} from './tasks-widget.mjs';
import {fitWidgetLayout} from './widget-layout.mjs';
import {dockOffset,joinedCorners} from './widget-docking.mjs';
import {createNotesController} from './notes-widget.mjs';
import {renderTimerDials} from './timer-dials.mjs';
import {sfx as menuSounds} from './cpfx.js';
import {playPinSound,revealWhenVisible,revealContent,sharpExit,windowArrival} from './window-effects.mjs';

    (function () {
      'use strict';

      const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      const host = window.chip;
      const embedded=!!window.mf;
      localizeWorkspaceMarkup(document);
      const floating=!embedded&&new URLSearchParams(location.search).get('widget');
      const desktopFolder = floating && floating.startsWith('folder-') ? floating.slice(7) : null;
      if (desktopFolder) document.body.classList.add('floating-folder');
      const shell = document.getElementById('capri-shell');
      const setWindowVisibility = (visible,motion) => {
        document.documentElement.dataset.motion = motion || 'auto';
        if(visible)windowArrival(shell,{sound:false});
        else if(!shell.classList.contains('window-departing'))sharpExit(shell,()=>{},{sound:false});
      };
      const controlWindow=action=>{
        if(!floating)return host.windowControl(action);
        if(action!=='close')return host.widgetControl(action);
        if(!shell.classList.contains('window-departing'))
          sharpExit(shell,()=>host.widgetControl('close'),{sound:false});
      };
      if(floating){
        syncResizeFrames(host);
        document.body.classList.add('floating-widget');
        shell.classList.add('cp-pre');
        host.onWidgetCorners(corners=>document.body.dataset.joined=corners);
      }
      let disk = null;
      let vaultSnapshot=null;
      function icons(root=document) {lucide.createIcons({root});}
      function positions(parent,selector){return new Map([...parent.querySelectorAll(selector)].map(e=>[e.dataset.wid || e.dataset.entry,e.getBoundingClientRect()]));}
      function cloneWidgetPreview(source){
        const clone=source.cloneNode(true);
        function copy(from,to){
          if(from.shadowRoot){const shadow=to.attachShadow({mode:'open'});for(const node of from.shadowRoot.childNodes)shadow.append(node.cloneNode(true));const originals=[...from.shadowRoot.querySelectorAll('*')],copies=[...shadow.querySelectorAll('*')];originals.forEach((node,i)=>{if('value' in node)copies[i].value=node.value;copies[i].scrollTop=node.scrollTop;copies[i].scrollLeft=node.scrollLeft;});shadow.querySelectorAll('[popover],.capri-toast').forEach(el=>el.remove());}
          [...from.children].forEach((child,i)=>copy(child,to.children[i]));
        }
        copy(source,clone);return clone;
      }
      function animatePositions(parent,selector,before,duration=200){
        if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
        const elements=[...parent.querySelectorAll(selector)];elements.forEach(el=>el.getAnimations().forEach(a=>a.cancel()));
        const frames=elements.map(el=>({el,a:before.get(el.dataset.wid||el.dataset.entry),b:el.getBoundingClientRect()}));
        for(const {el,a,b} of frames)if(!el.classList.contains('widget-drag-source') && a && (a.x!==b.x||a.y!==b.y))el.animate([{transform:`translate(${a.x-b.x}px,${a.y-b.y}px)`},{transform:'none'}],{id:'widget-position',duration,easing:'cubic-bezier(.2,.8,.2,1)'});
      }

      let system = null;
      const chipCount=()=>`${chips.length} ${tx('чип.')}`;
      const gb=b=>(b/1073741824).toLocaleString(document.documentElement.lang,{maximumFractionDigits:1})+' '+tx('ГБ');
      function renderSystem(){if(embedded && activeMode!=='desktop')return;document.querySelectorAll('[data-system]').forEach(el=>{el.innerHTML=system ? `<div class="resource"><span>${tx('ЦП')}</span><strong>${system.cpuPercent ?? '—'}%</strong><meter min="0" max="100" value="${system.cpuPercent || 0}"></meter></div><div class="resource"><span>${tx('Оперативная память')}</span><strong>${gb(system.memoryUsed)} / ${gb(system.memoryTotal)}</strong><meter min="0" max="${system.memoryTotal}" value="${system.memoryUsed}"></meter></div><div class="resource"><span>${tx('Диск хранилища')}</span><strong>${diskPercent()} · ${disk ? gb(disk.used)+' / '+gb(disk.total) : '—'}</strong><meter min="0" max="${disk?.total || 1}" value="${disk?.used || 0}"></meter></div><small>${tx('Время работы: ')}${Math.floor(system.uptime/3600)} ${tx('ч')} ${Math.floor(system.uptime%3600/60)} ${tx('мин')}</small>` : tx('Получаю данные системы…');});}

      const diskPercent = () => disk?.total ? Math.round(disk.used / disk.total * 100) + '%' : '—';
      const diskFree = () => disk ? (disk.free / 1073741824).toLocaleString(document.documentElement.lang, {maximumFractionDigits:1}) + ' '+tx('ГБ свободно') : tx('Диск недоступен');
      async function run(task) {try {return await task();} catch(e) {toast(e.message || String(e));}}
      async function action(name, input) {
        const result = await host.action(name, input);
        if(result?.ok === false) throw Error(result.error || tx('Операция не выполнена'));
        await refresh(); return result;
      }
      async function refresh() {
        const data = await host.state();
        if(floating)document.documentElement.dataset.motion=data.motion||"auto";
        const snapshot=JSON.stringify([data.tabs,data.items]);
        const changed=snapshot!==vaultSnapshot;vaultSnapshot=snapshot;
        folders = data.tabs;
        chips = data.items.map(c => ({...c, folderId:c.tabId, ext:(c.name.includes('.')?c.name.split('.').pop():{text:'TXT',link:'URL',media:'MEDIA'}[c.kind] || 'FILE').toUpperCase().slice(0,8)}));
        if(activeFolderId && !folders.some(f => f.id === activeFolderId)) activeFolderId=null;
        if (desktopFolder && !folders.some(f=>f.id===desktopFolder)) {controlWindow('close');return;}
        if(changed)renderVault();
        renderDiskUsage();
      }
      function renderDiskUsage() {
        document.querySelectorAll('[data-disk-percent]').forEach(e => e.textContent=diskPercent());
        document.querySelectorAll('[data-disk-free]').forEach(e => e.textContent=diskFree());
      }
      function ask(label, value='') {
        return new Promise(resolve => {
          const d=document.getElementById('text-dialog');
          document.getElementById('text-label').textContent=label;
          const input=document.getElementById('text-value');input.value=value;
          d.onclose=()=>resolve(d.returnValue==='save' ? input.value.trim() : '');
          d.showModal();input.focus();
        });
      }
      let interfaceSound = null;
      import('./sound-palette.mjs').then(({ interfaceAudio, typingFeedback }) => { interfaceSound = interfaceAudio; typingFeedback(document, () => soundOn); }).catch(() => {});
      let soundOn = true;

      const sfx = {
        tone(f0, f1, dur, vol, type, at) {
          if (soundOn) interfaceSound?.tone({ f0, f1, dur, vol, at });
        },
        click() { if (soundOn) interfaceSound?.play('click'); },
        chime() { if (soundOn) interfaceSound?.play('done'); }
      };

      const folderSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h6.5l2 2H21v10H3z"/></svg>';

      const $ = (id) => document.getElementById(id);
      const toast = (msg) => {
        const el = $('capri-toast');
        el.textContent = msg;
        el.classList.add('is-visible');
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.remove('is-visible'), 1600);
      };

      // ---------- Данные Хранилища ----------
      let folders = [];
      let chips = [];
      let activeMode = 'desktop';
      let activeFolderId = null;

      // ---------- Данные Переставляемых Виджетов ----------
      const DEFAULT_WIDGETS = [
        { id: 'w-timer', type: 'timer', span: 'span-7', title: 'Таймеры и напоминания', green: false },
        { id: 'w-queue', type: 'queue', span: 'span-5', title: 'В очереди', green: true },
        { id: 'w-note', type: 'note', span: 'span-6', title: 'Заметка', green: false },
        { id: 'w-tasks', type: 'tasks', span: 'span-7', title: 'Мои задачи', green: true },
        { id: 'w-sys', type: 'sys', span: 'span-5', title: 'Система и Диск', green: false }
      ];

      let widgets = DEFAULT_WIDGETS.map((w) => ({ ...w }));
      let timerForm = { h: 0, m: 5, s: 0 };
      let timerDraft = '';
      let timers = [];
      let noteText = '';
      let layoutMode='normal';
      let widgetExpansion=null;
      const openWidgets = new Map();
      let widgetMotion = [];
      let responsiveLayout=new Map(),layoutWidth=0;
      let layoutScroll={normal:{x:0,y:0},expanded:{x:0,y:0}};
      let tasks = [];
      let saved;
      try {saved=JSON.parse(localStorage.getItem('capri.desktop.v1') || 'null');} catch {}
      if(saved) {
        if(Array.isArray(saved.widgets)) widgets=saved.widgets.filter(w=>DEFAULT_WIDGETS.some(d=>d.type===w.type));
        for(const w of widgets)if(w.layouts?.normal && Number.isFinite(w.layouts.normal.x) && Number.isFinite(w.layouts.normal.y)){w.x=w.layouts.normal.x;w.y=w.layouts.normal.y;}
        if(saved.layoutScroll && typeof saved.layoutScroll==='object')layoutScroll={...layoutScroll,...saved.layoutScroll};
        timers=Array.isArray(saved.timers)?saved.timers:[];
        noteText=typeof saved.noteText==='string'?saved.noteText:'';
        tasks=Array.isArray(saved.tasks)?saved.tasks:[];
        soundOn=saved.soundOn!==false;
      }
      if(floating){
        widgets=DEFAULT_WIDGETS.filter(w=>w.type===floating).map(w=>({...w,x:0,y:0}));
        timers=[];noteText='';
      }
      let floatingExpanded=false;
      const expandFloating=floating && createWindowExpansion({
        frame:$('capri-shell'),
        plan:expanded=>host.widgetPlan(expanded),
        commit:(expanded,smooth)=>host.widgetExpand(expanded,smooth),
        reduced:()=>document.documentElement.dataset.motion==='reduced'||matchMedia('(prefers-reduced-motion: reduce)').matches,
        nativeResize:true
      });
      let resizing=false;
      async function resizeFloating(expanded){
        floatingExpanded=expanded;
        if(resizing)return;
        resizing=true;
        try{
          let requested;
          do{
            requested=floatingExpanded;
            await expandFloating(requested);
          }while(requested!==floatingExpanded);
          if(!floatingExpanded&&pendingWidgetRender){pendingWidgetRender=false;renderWidgets();}
        }finally{resizing=false;}
      }
      window.addEventListener('storage',e=>{
        if(e.key!=='capri.desktop.v1'||!e.newValue)return;
        const data=JSON.parse(e.newValue);
        if(data.tasks&&JSON.stringify(data.tasks)!==JSON.stringify(tasks)){
          tasks=data.tasks;
          if(floating==='tasks'&&floatingExpanded)pendingWidgetRender=true;
          else if(!floating||floating==='tasks')renderWidgets();
        }
      });
      for(const w of widgets)if(w.type==='tasks'&&!w.taskWidgetVersion){w.taskWidgetVersion=1;w.width=436;w.height=418;delete w.x;delete w.y;delete w.layouts;}
      function preferredWidget(w){return {...w,...(widgetExpansion?.get(w.id)||responsiveLayout.get(w.id)||{})};}
      function commitWidgetLayout(updateSizes=false){responsiveLayout=new Map(widgets.map(w=>[w.id,{x:w.x,y:w.y,width:updateSizes?w.width:responsiveLayout.get(w.id)?.width||w.width,height:updateSizes?w.height:responsiveLayout.get(w.id)?.height||w.height}]));}
      function save() {try {
        if(floating){
          if(floating==='tasks'){
            const data=JSON.parse(localStorage.getItem('capri.desktop.v1')||'{}');
            if(JSON.stringify(data.tasks)!==JSON.stringify(tasks))localStorage.setItem('capri.desktop.v1',JSON.stringify({...data,tasks}));
          }
          return;
        }
        const savedWidgets=widgets.map(preferredWidget);for(const w of savedWidgets)if(Number.isFinite(w.x)&&Number.isFinite(w.y)){w.layouts ||= {};w.layouts[layoutMode]={x:w.x,y:w.y};}localStorage.setItem('capri.desktop.v1',JSON.stringify({widgets:savedWidgets,timers:timers.filter(t=>!t.native),noteText,tasks,soundOn,layoutScroll}));} catch {}}
      window.addEventListener('beforeunload',()=>{const pane=$('pane-desktop');if(pane)layoutScroll[layoutMode]={x:pane.scrollLeft,y:pane.scrollTop};save();});
      let dragWidgetId = null,pendingWidgetRender=false;
      document.addEventListener('notes:collapsed',()=>{if(pendingWidgetRender){pendingWidgetRender=false;renderWidgets();}});
      function switchWidgetLayout(expanded){
        const next=expanded?'expanded':'normal';if(next===layoutMode)return;
        const pane=$('pane-desktop'),grid=$('widgets-grid');
        const animate = document.documentElement.dataset.motion !== 'reduced' && !widgetExpansion;
        const before = animate ? positions(grid,'.w-card') : null;
        if(dragWidgetId){document.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true}));}
        layoutScroll[layoutMode]={x:pane.scrollLeft,y:pane.scrollTop};
        for(const w of widgets){const preferred=preferredWidget(w);w.layouts ||= {};if(Number.isFinite(preferred.x)&&Number.isFinite(preferred.y))w.layouts[layoutMode]={x:preferred.x,y:preferred.y};const target=w.layouts[next] || w.layouts[layoutMode];Object.assign(w,preferred);if(target){w.x=target.x;w.y=target.y;}}
        layoutMode=next;widgetExpansion=null;commitWidgetLayout();fitDesktop(grid);if(openWidgets.size)updateWidgetLayout(grid);save();
        const target=layoutScroll[next]||{x:0,y:0};
        pane.scrollTo({left:target.x||0,top:target.y||0,behavior:'instant'});
        if(before)animatePositions(grid,'.w-card',before,160);
      }
      if(embedded)document.addEventListener('capri:workspace-layout',e=>switchWidgetLayout(!!e.detail?.expanded));
      $('pane-desktop')?.addEventListener('wheel',e=>{const pane=$('pane-desktop');if(e.shiftKey && Math.abs(e.deltaY)>Math.abs(e.deltaX) && pane.scrollWidth>pane.clientWidth){e.preventDefault();pane.scrollLeft+=e.deltaY;}},{passive:false});

      function pad(n) { return String(n).padStart(2, '0'); }

      const widgetLimits={
        timer:{minW:360,maxW:640,minH:300,maxH:520,width:420,height:320},
        queue:{minW:260,maxW:600,minH:140,maxH:600,width:300,height:180},
        note:{minW:260,maxW:700,minH:160,maxH:650,width:320,height:220},
        tasks:{minW:436,maxW:800,minH:250,maxH:650,width:436,height:418},
        sys:{minW:300,maxW:600,minH:240,maxH:460,width:330,height:250}
      };
      function sizeWidget(w,el){const l=widgetLimits[w.type];w.width=Math.max(l.minW,Math.min(l.maxW,w.width||l.width));w.height=Math.max(l.minH,Math.min(l.maxH,w.height||l.height));el.style.width=w.width+'px';el.style.height=w.height+'px';el.style.minWidth=l.minW+'px';el.style.minHeight=l.minH+'px';el.style.maxWidth=l.maxW+'px';el.style.maxHeight=l.maxH+'px';}
      const widgetGap=14;
      function layoutWidgets(grid){
        for(const w of widgets)if(!responsiveLayout.has(w.id))responsiveLayout.set(w.id,{x:w.x,y:w.y,width:w.width,height:w.height});
        fitDesktop(grid);commitMissingPositions();
      }
      function commitMissingPositions(){for(const w of widgets){const preferred=responsiveLayout.get(w.id);if(!Number.isFinite(preferred?.x)||!Number.isFinite(preferred?.y))responsiveLayout.set(w.id,{x:w.x,y:w.y,width:w.width,height:w.height});}}
      function updateWidgetLayout(grid) {
        const reduced = document.documentElement.dataset.motion === 'reduced'
          || matchMedia('(prefers-reduced-motion: reduce)').matches;
        const before = positions(grid, '.w-card');
        const oldHeight = grid.getBoundingClientRect().height;
        widgetMotion.forEach(animation => animation.cancel());
        widgetMotion = [];
        const cards = [...grid.querySelectorAll(':scope > .w-card')];
        for (const card of cards) {
          for (const animation of card.getAnimations()) {
            if (animation.id === 'widget-position') animation.cancel();
          }
        }
        if (!widgetExpansion) widgetExpansion = new Map(widgets.map(w => [w.id, {...w}]));
        const available = Math.max(1, $('pane-desktop').clientWidth - 6);
        const active = [];
        for (const w of widgets) {
          const original = widgetExpansion.get(w.id);
          Object.assign(w, original);
          const mode = openWidgets.get(w.id);
          if (!mode) continue;
          if (mode === 'expanded') {
            w.width = Math.max(original.width, Math.min(w.type === 'tasks' ? 880 : 920, available));
            w.height = w.type === 'tasks' ? 565 : 560;
            w.x = Math.max(0, Math.min(original.x, available - w.width));
          } else {
            w.height = 46;
          }
          active.push(w);
        }
        if (active.length) {
          const rest = widgets.filter(w => !openWidgets.has(w.id));
          const fitted = fitWidgetLayout([...active, ...rest], available, widgetGap);
          for (const w of widgets) Object.assign(w, fitted.get(w.id));
        }
        for (const card of cards) {
          const w = widgets.find(item => item.id === card.dataset.wid);
          if (!w || !card.classList.contains('imported-notes-card')) continue;
          const limits = widgetLimits[w.type];
          card.style.minHeight = openWidgets.get(w.id) === 'minimized' ? '46px' : limits.minH + 'px';
          card.style.maxWidth = openWidgets.has(w.id) ? 'none' : limits.maxW + 'px';
          card.style.maxHeight = openWidgets.has(w.id) ? 'none' : limits.maxH + 'px';
          card.style.width = w.width + 'px';
          card.style.height = w.height + 'px';
        }
        applyWidgetPositions(grid);
        const finish = () => {
          if (openWidgets.size) return;
          widgetExpansion = null;
          requestFit();
          save();
          document.dispatchEvent(new Event('notes:collapsed'));
        };
        if (reduced) { finish(); return; }
        const timing = {duration: 280, easing: 'cubic-bezier(.22,1,.36,1)'};
        const newHeight = grid.getBoundingClientRect().height;
        const frames = cards.map(card => ({
          card, start: before.get(card.dataset.wid), end: card.getBoundingClientRect(),
        }));
        for (const {card, start, end} of frames) {
          if (!start) continue;
          const dx = start.x - end.x, dy = start.y - end.y;
          const from = {}, to = {};
          if (dx || dy) {
            from.transform = `translate(${dx}px, ${dy}px)`;
            to.transform = 'none';
          }
          if (start.width !== end.width || start.height !== end.height) {
            from.minHeight = to.minHeight = '0px';
            from.maxWidth = to.maxWidth = 'none';
            from.maxHeight = to.maxHeight = 'none';
            from.width = start.width + 'px';
            from.height = start.height + 'px';
            to.width = end.width + 'px';
            to.height = end.height + 'px';
          }
          if (Object.keys(from).length) widgetMotion.push(card.animate([from, to], timing));
        }
        if (oldHeight !== newHeight) {
          widgetMotion.push(grid.animate([{height: oldHeight + 'px'}, {height: newHeight + 'px'}], timing));
        }
        const running = widgetMotion;
        Promise.allSettled(running.map(animation => animation.finished)).then(() => {
          if (widgetMotion !== running) return;
          widgetMotion = [];
          finish();
        });
      }
      function fitDesktop(grid){
        const width=$('pane-desktop').clientWidth-6;if(width<=0){layoutWidth=0;applyWidgetPositions(grid);return;}
        const fitted=fitWidgetLayout(widgets.map(w=>({...w,...responsiveLayout.get(w.id)})),width,widgetGap);
        for(const w of widgets){Object.assign(w,fitted.get(w.id));const el=grid.querySelector(`[data-wid="${w.id}"]`);if(el){el.style.width=w.width+'px';el.style.height=w.height+'px';}}
        layoutWidth=width;applyWidgetPositions(grid);
      }
      /* Layout changes only positions and available width; card DOM stays intact. */
      let fitFrame=0;
      function requestFit() {
        if (floating || fitFrame) return;
        fitFrame = requestAnimationFrame(() => {
          fitFrame = 0;
          if (activeMode !== 'desktop' || dragWidgetId || document.body.classList.contains('resizing-widget')) return;
          const grid = $('widgets-grid');
          if (!grid?.children.length) return;
          const width = $('pane-desktop').clientWidth - 6;
          if (width <= 0 || width === layoutWidth) return;
          if (widgetExpansion) {
            if (!openWidgets.size) return;
            widgetExpansion = null;
            fitDesktop(grid);
            updateWidgetLayout(grid);
          } else {
            fitDesktop(grid);
          }
        });
      }
      new ResizeObserver(requestFit).observe($('pane-desktop'));
      document.addEventListener('capri:workspace-transition-end',requestFit);
      document.addEventListener('capri:workspace-transition-end',()=>{if(pendingWidgetRender&&!widgetExpansion){pendingWidgetRender=false;renderWidgets();}requestFit();});
      function applyWidgetPositions(grid){
        for(const el of grid.querySelectorAll(':scope>.w-card')){
          const w=widgets.find(w=>w.id===el.dataset.wid);
          if(!w)continue;
          el.style.left=w.x+'px';
          el.style.top=w.y+'px';
          if(!floating)el.dataset.joined=joinedCorners(w,widgets);
        }
        grid.style.height=Math.max(180,...widgets.map(w=>w.y+w.height))+24+'px';
        grid.style.minWidth='0px';
      }
      function resolveWidgetCollisions(moved,grid,initial,group=[moved]){
        const width=Math.max(moved.x+moved.width,$('pane-desktop').clientWidth-6);
        const rest=widgets.filter(w=>!group.includes(w)).map(w=>({...w,x:initial.get(w.id)?.x,y:initial.get(w.id)?.y}));
        const fitted=fitWidgetLayout([...group,...rest],width,widgetGap);
        for(const w of widgets){const {x,y}=fitted.get(w.id);w.x=x;w.y=y;}
        applyWidgetPositions(grid);
      }
      function wireWidgetDrag(card,w,grid,heading){
        const head=heading||card.querySelector('.w-head');head.draggable=false;head.ondragstart=e=>e.preventDefault();
        if(floating){
          head.style.touchAction='none';
          head.onpointerdown=e=>{
            if(e.button!==0||e.target.closest('button,input,textarea,select,a,[contenteditable]'))return;
            e.preventDefault();
            head.setPointerCapture(e.pointerId);
            let active=false,frame=0,last=e;
            const send=()=>{frame=0;host.widgetDrag('move',last.screenX,last.screenY);};
            head.onpointermove=m=>{
              if(m.pointerId!==e.pointerId)return;
              if(!active){
                if(Math.hypot(m.screenX-e.screenX,m.screenY-e.screenY)<4)return;
                active=true;
                host.widgetDrag('start',e.screenX,e.screenY);
              }
              last=m;
              if(!frame)frame=requestAnimationFrame(send);
            };
            head.onpointerup=head.onpointercancel=head.onlostpointercapture=()=>{
              head.onpointermove=head.onpointerup=head.onpointercancel=head.onlostpointercapture=null;
              if(frame){cancelAnimationFrame(frame);send();}
              if(active)host.widgetDrag('end',last.screenX,last.screenY);
            };
          };
          return;
        }
        head.onpointerdown=e=>{
          if(e.button!==0 || e.target.closest('button') || document.querySelector('.imported-notes-expanded'))return;e.preventDefault();e.stopPropagation();
          const startX=e.clientX,startY=e.clientY,startRect=card.getBoundingClientRect();
          let active=false,ghost=null,raf=0,px=e.clientX,py=e.clientY,dirty=true,lastReorder=0;
          head.setPointerCapture(e.pointerId);
          const scrollParents=[];for(let el=grid.parentElement;el;el=el.parentElement)if(/auto|scroll/.test(getComputedStyle(el).overflowX+' '+getComputedStyle(el).overflowY))scrollParents.push(el);
          const initialPositions=new Map(widgets.map(w=>[w.id,{x:w.x,y:w.y}]));
          function reorder(){
            const base=grid.getBoundingClientRect(),origin=initialPositions.get(w.id),width=$('pane-desktop').clientWidth-6;
            const group=[w];
            const left=Math.min(...group.map(item=>initialPositions.get(item.id).x));
            const top=Math.min(...group.map(item=>initialPositions.get(item.id).y));
            const right=Math.max(...group.map(item=>initialPositions.get(item.id).x+item.width));
            let dx=Math.max(-left,Math.min(width-right,Math.round((startRect.left-base.left+px-startX)/8)*8-origin.x));
            let dy=Math.max(-top,Math.round((startRect.top-base.top+py-startY)/8)*8-origin.y);
            if(!e.altKey){
              const neighbours=widgets.filter(item=>!group.includes(item)).map(item=>({...item,...initialPositions.get(item.id)}));
              const offset=dockOffset({...w,x:origin.x+dx,y:origin.y+dy},neighbours);
              if(offset&&left+dx+offset.x>=0&&right+dx+offset.x<=width&&top+dy+offset.y>=0){dx+=offset.x;dy+=offset.y;}
            }
            const x=origin.x+dx,y=origin.y+dy;
            if(w.x===x && w.y===y)return;
            const before=positions(grid,'.w-card');
            for(const item of group){const initial=initialPositions.get(item.id);item.x=initial.x+dx;item.y=initial.y+dy;}
            resolveWidgetCollisions(w,grid,initialPositions,group);animatePositions(grid,'.w-card',before);
          }
          let previewing=false, lastPreview=0, pointer=e;
          function tick(){
            if(!active)return;
            ghost.style.transform=`translate(${px-startX}px,${py-startY}px)`;
            if(embedded){
              const outside=px<0||py<0||px>=innerWidth||py>=innerHeight;
              if(outside){
                ghost.style.visibility='hidden';
                if(!previewing||dirty||performance.now()-lastPreview>1000){
                  host.widgetDetachPreview('move',w.type,{x:pointer.screenX-startX+startRect.left,
                    y:pointer.screenY-startY+startRect.top,width:startRect.width,height:startRect.height});
                  lastPreview=performance.now();
                }
                dirty=false;previewing=true;return;
              }
              if(previewing){host.widgetDetachPreview('hide');ghost.style.visibility='';previewing=false;}
            }
            for(const el of scrollParents){const r=el.getBoundingClientRect(),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom),zone=60;
              const speed=py<top+zone?-Math.min(20,(top+zone-py)*.35):py>bottom-zone?Math.min(20,(py-bottom+zone)*.35):0;
              const left=Math.max(0,r.left),right=Math.min(innerWidth,r.right);
              const speedX=px<left+zone?-Math.min(20,(left+zone-px)*.35):px>right-zone?Math.min(20,(px-right+zone)*.35):0;
              if(speed && el.scrollHeight>el.clientHeight){const old=el.scrollTop;el.scrollTop+=speed;if(el.scrollTop!==old)dirty=true;}
              if(speedX && el.scrollWidth>el.clientWidth){const old=el.scrollLeft;el.scrollLeft+=speedX;if(el.scrollLeft!==old)dirty=true;}
            }
            if(dirty && performance.now()-lastReorder>90){reorder();dirty=false;lastReorder=performance.now();}
          }
          const move=m=>{
            pointer=m;
            if(px!==m.clientX || py!==m.clientY)dirty=true;px=m.clientX;py=m.clientY;if(!active && Math.hypot(px-startX,py-startY)<6)return;
            if(!active){active=true;dragWidgetId=w.id;applyWidgetPositions(grid);card.classList.add('widget-drag-source');ghost=cloneWidgetPreview(card);ghost.classList.remove('widget-drag-source');ghost.classList.add('widget-drag-ghost','embedded-workspace');ghost.removeAttribute('id');ghost.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));ghost.style.opacity='.85';ghost.style.left=startRect.left+'px';ghost.style.top=startRect.top+'px';ghost.style.width=startRect.width+'px';ghost.style.height=startRect.height+'px';document.body.append(ghost);document.body.classList.add('dragging-widget');raf=setInterval(tick,25);}
            tick();m.preventDefault();
          };
          const cancel=()=>end({type:'pointercancel'});
          const end=m=>{
            window.removeEventListener('blur',cancel);
            head.removeEventListener('lostpointercapture',cancel);
            if(active&&m.type==='pointerup'){px=m.clientX;py=m.clientY;reorder();}
            clearInterval(raf);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',end,true);document.removeEventListener('pointercancel',end,true);
            if(active){ghost.remove();card.classList.remove('widget-drag-source');document.body.classList.remove('dragging-widget');const outside=embedded&&m.type==='pointerup'&&(m.clientX<0||m.clientY<0||m.clientX>=innerWidth||m.clientY>=innerHeight);
            if(outside)host.detach(w.type,{x:m.screenX-(startX-startRect.left),y:m.screenY-(startY-startRect.top),width:startRect.width,height:startRect.height}).catch(error=>toast(error.message));
            if(previewing)host.widgetDetachPreview('hide');
            if(outside||m.type==='pointercancel'){for(const w of widgets)Object.assign(w,initialPositions.get(w.id));applyWidgetPositions(grid);}else{widgets.sort((a,b)=>a.y-b.y||a.x-b.x);widgets.forEach(w=>grid.append(grid.querySelector(`[data-wid="${w.id}"]`)));commitWidgetLayout();save();}}
            active=false;dragWidgetId=null;applyWidgetPositions(grid);if(pendingWidgetRender){pendingWidgetRender=false;renderWidgets();}try{head.releasePointerCapture(e.pointerId);}catch{}
          };
          window.addEventListener('blur',cancel);
          head.addEventListener('lostpointercapture',cancel);
          document.addEventListener('pointermove',move,true);document.addEventListener('pointerup',end,true);document.addEventListener('pointercancel',end,true);
        };
      }
      function renderWidgets() {
        if(dragWidgetId || document.body.classList.contains('resizing-widget') || document.body.classList.contains('workspace-transitioning') || widgetExpansion){pendingWidgetRender=true;return;}
        save();
        const grid = $('widgets-grid');
        const before=positions(grid,'.w-card');
        grid.replaceChildren();
        for(const w of widgets)Object.assign(w,responsiveLayout.get(w.id)||{});

        widgets.forEach((w, idx) => {
          const card = document.createElement('section');
          card.className = `w-card ${w.span}`;
          card.style.setProperty('--i', String(idx));
          card.draggable = false;
          card.dataset.wid = w.id;
          sizeWidget(w,card);

          let bodyHtml = '';
          if (w.type === 'timer') {
            bodyHtml = `
              <div class="timer-dials timer-dials-widget" id="dials-${w.id}"></div>
              <input type="text" class="capri-input" data-role="timer-note" placeholder="${tx('Что напомнить? Например: проверить сборку…')}">
              <div class="timer-row">
                <button type="button" class="preset-chip" data-sec="60">1:00</button>
                <button type="button" class="preset-chip is-active" data-sec="300">5:00</button>
                <button type="button" class="preset-chip" data-sec="600">10:00</button>
                <button type="button" class="btn-slanted-green" data-role="launch">${tx('ЗАПУСТИТЬ →')}</button>
              </div>
            `;
          } else if (w.type === 'queue') {
            bodyHtml = '<div class="queue-list"></div>';
          } else if (w.type === 'note') {
            bodyHtml = '<div class="notes-widget" data-notes-widget></div>';
          } else if (w.type === 'tasks') {
            bodyHtml = '<div data-tasks-widget></div>';
          } else if (w.type === 'sys') {
            bodyHtml = '<div class="system-summary" data-system></div>';
          }

          card.innerHTML = `
            <div class="w-head">
              <div class="w-head__left">
                <span class="w-drag-dots">⋮⋮</span>
                <span class="w-tag${w.green ? ' is-green' : ''}">${escape(tx(w.title))}</span>
              </div>
              <div class="w-head__acts">
                ${w.type === 'tasks' ? `<button type="button" class="w-act-link" data-wa="add-task">${tx('+ Задача')}</button>` : ''}
              </div>
            </div>
            <div class="widget-body">${bodyHtml}</div>
            ${['n','s','e','w','ne','nw','se','sw'].map(edge=>`<div class="widget-resize edge-${edge}" data-edge="${edge}"></div>`).join('')}
          `;
          if(w.type==='note'||w.type==='tasks'){
            card.classList.add('imported-notes-card');
            card.addEventListener('notes:mounted',e=>{
              if(floating){
                const head=e.detail.head;
                for(const button of head.querySelectorAll('.head-min-btn'))button.style.display='none';
                wireWidgetDrag(card,w,grid,head);
              }else wireWidgetDrag(card,w,grid,e.detail.head);
            });
            card.addEventListener('notes:resize', event => {
              const {expanded, minimized} = event.detail;
              if (floating) {
                resizeFloating(expanded);
                return;
              }
              if (expanded || minimized) openWidgets.set(w.id, expanded ? 'expanded' : 'minimized');
              else openWidgets.delete(w.id);
              updateWidgetLayout(grid);
            });
            if(w.type==='note')notes.mount(card.querySelector('[data-notes-widget]'));
            else mountTasksWidget(card.querySelector('[data-tasks-widget]'),{getTasks:()=>tasks,saveTasks:items=>{tasks=items;save();}});
          }
          if(w.type==='timer'){
            renderTimerDials(card.querySelector('.timer-dials-widget'), timerForm, () => {
              if (soundOn) menuSounds.timerStep();
            });
            const input=card.querySelector('[data-role="timer-note"]');
            input.value=timerDraft;
            input.addEventListener('input',()=>{timerDraft=input.value;});
          }
          card.querySelectorAll('[data-home]').forEach(b=>b.onclick=()=>{if(b.dataset.home==='quick')document.getElementById('workspace-quick-settings')?.showModal();else if(b.dataset.home==='chat')document.dispatchEvent(new CustomEvent('capri:navigate',{detail:'chat'}));else document.getElementById('home-quick-'+b.dataset.home)?.click();});
          if (w.type === 'queue') {
            const list = card.querySelector('.queue-list');
            list.innerHTML = timerRows();
            list.onclick = e => {
              const button = e.target.closest('[data-delete-timer]');
              if (!button || button.disabled) return;
              e.stopPropagation();
              button.disabled = true;
              run(async () => {
                try {
                  await host.timer('remove', {id:button.dataset.deleteTimer});
                  await syncTimers();
                } finally { button.disabled = false; }
              });
            };
          }
          card.querySelectorAll('[data-delete-task]').forEach(b=>b.onclick=e=>{e.stopPropagation();tasks=tasks.filter(t=>t.id!==b.dataset.deleteTask);renderWidgets();});
          card.querySelectorAll('[data-edge]').forEach(handle=>handle.onpointerdown=e=>{
            e.preventDefault();e.stopPropagation();handle.setPointerCapture(e.pointerId);
            const edge=handle.dataset.edge,start=card.getBoundingClientRect(),x=e.clientX,y=e.clientY;
            const limits=widgetLimits[w.type],initialLayout=new Map(widgets.map(w=>[w.id,{x:w.x,y:w.y}]));
            document.body.classList.add('resizing-widget');
            const move=m=>{
              const before=positions(grid,'.w-card');
              if(/[ew]/.test(edge))w.width=Math.max(limits.minW,Math.min(limits.maxW,start.width+(m.clientX-x)*(edge.includes('w')?-1:1)));
              if(/[ns]/.test(edge))w.height=Math.max(limits.minH,Math.min(limits.maxH,start.height+(m.clientY-y)*(edge.includes('n')?-1:1)));sizeWidget(w,card);resolveWidgetCollisions(w,grid,initialLayout);
              animatePositions(grid,'.w-card',before);
            };
            let finished=false;
            const end=()=>{if(finished)return;finished=true;document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',end,true);document.removeEventListener('pointercancel',end,true);handle.onlostpointercapture=null;document.body.classList.remove('resizing-widget');commitWidgetLayout(true);save();if(pendingWidgetRender){pendingWidgetRender=false;renderWidgets();}try{handle.releasePointerCapture(e.pointerId);}catch{}};
            document.addEventListener('pointermove',move,true);document.addEventListener('pointerup',end,true);document.addEventListener('pointercancel',end,true);handle.onlostpointercapture=end;
          });

          wireWidgetDrag(card,w,grid);

          // Внутренние события виджетов
          card.querySelector('[data-wa="add-task"]')?.addEventListener('click', async () => {
            const t = await ask(tx('Новая задача'));
            if (t && t.trim()) { tasks.unshift({ id: 't-' + Date.now(), text: t.trim(), done: false }); sfx.click(); renderWidgets(); }
          });
          card.querySelectorAll('[data-tid]').forEach((r) => {
            r.onclick = (event) => {
              if(event?.target?.closest('[data-delete-task]'))return;
              const t = tasks.find((x) => x.id === r.dataset.tid);
              if (t) { t.done = !t.done; sfx.click(); renderWidgets(); }
            };
          });
          card.querySelector('[data-role="note-area"]')?.addEventListener('input', (e) => { noteText = e.target.value; save(); });

          card.querySelectorAll('[data-u]').forEach((b) => {
            b.onclick = () => {
              const u = b.dataset.u, d = Number(b.dataset.d), max = u === 'h' ? 99 : 59;
              timerForm[u] = (timerForm[u] + d + (max + 1)) % (max + 1);
              sfx.click(); renderWidgets();
            };
          });
          card.querySelectorAll('.preset-chip').forEach((p) => {
            p.onclick = () => {
              const sec = Number(p.dataset.sec);
              timerForm = { h: Math.floor(sec / 3600), m: Math.floor((sec % 3600) / 60), s: sec % 60 };
              sfx.click(); renderWidgets();
            };
          });
          card.querySelector('[data-role="launch"]')?.addEventListener('click', () => run(async () => {
            const total = timerForm.h * 3600 + timerForm.m * 60 + timerForm.s;
            if (total <= 0) return;
            const noteInp = card.querySelector('[data-role="timer-note"]');
            const label = noteInp?.value.trim().slice(0,180) || tx('Таймер завершён');
            await host.timer('add',{at:Date.now()+total*1000,text:label===tx('Таймер завершён')?label:tx('Таймер завершён. ')+label});
            await syncTimers();sfx.click();toast(`Запущено: ${label}`);
          }));


          grid.appendChild(card);
        });
        layoutWidgets(grid);save();animatePositions(grid,'.w-card',before);icons();renderSystem();
      }

      function timerRows(){
        return timers.length
          ? timers.map((t) => {
              const h = Math.floor(t.rem / 3600), m = Math.floor((t.rem % 3600) / 60), s = t.rem % 60;
              const cancel = tx(t.kind==='shutdown'?'Отменить выключение':t.kind==='restart'?'Отменить перезагрузку':t.kind==='reminder'?'Удалить напоминание':'Удалить таймер');
              return `<div class="queue-item"><span title="${escape(t.label)}">${escape(t.label)}</span><span class="queue-item__time" data-timer="${escape(t.id)}">${pad(h)}:${pad(m)}:${pad(s)}</span><button class="item-delete" data-delete-timer="${escape(t.id)}" title="${escape(cancel)}" aria-label="${escape(cancel)}"><i data-lucide="trash-2"></i></button></div>`;
            }).join('')
          : `<div>${tx('Активных таймеров нет.')}</div>`;
      }
      let syncingTimers=false;
      async function syncTimers(){
        if(syncingTimers)return;syncingTimers=true;
        try{
          const list=await host.timer('list');
          const now=Date.now();
          const labels={shutdown:tx('Выключение ПК'),restart:tx('Перезагрузка ПК')};
          const upcoming=list.filter(t=>t.at>now).map(t=>({
            id:t.id, kind:t.kind, deadline:t.at, rem:Math.ceil((t.at-now)/1000), native:true,
            label:labels[t.kind] || (t.kind==='reminder'?tx('Напоминание')+' · ':'') + t.text,
          }));
          const changed=timers.length!==upcoming.length || upcoming.some((t,i)=>
            t.id!==timers[i].id || t.label!==timers[i].label || t.deadline!==timers[i].deadline);
          timers=upcoming;
          if(changed)document.querySelectorAll('.queue-list').forEach(list=>{
            list.innerHTML=timerRows();
            icons(list);
          });
          if(!changed){
            const remaining = new Map(timers.map(t=>[String(t.id),t.rem]));
            document.querySelectorAll('.queue-list [data-timer]').forEach(el=>{
              const rem=remaining.get(el.dataset.timer);
              if(rem!=null)el.textContent=[Math.floor(rem/3600),Math.floor(rem%3600/60),rem%60].map(pad).join(':');
            });
          }
        }finally{syncingTimers=false;}
      }
      async function initializeTimers(){
        const legacy=timers.filter(t=>!t.native);
        for(const t of legacy){
          await host.timer('add',{at:Math.max(Date.now()+1500,t.deadline||Date.now()),text:tx('Таймер завершён. ')+t.label});
        }
        await syncTimers();
        if(legacy.length)save();
      }
      run(initializeTimers);
      setInterval(()=>{
        if(!document.hidden && activeMode==='desktop' && (!floating || floating==='queue'))run(syncTimers);
      },1000);

      // ---------- Рендер Хранилища (Дерево как на Фото 1 + сетка) ----------
      function getFolder(id) { return id ? folders.find((f) => f.id === id) || null : null; }
      function countFolder(id) {
        if (!id) return chips.length;
        let n = chips.filter((c) => c.folderId === id).length;
        folders.filter((f) => f.parentId === id).forEach((s) => { n += countFolder(s.id); });
        return n;
      }


      const selection=new Set(), cut=new Set(), previewCache=new Map();
      let vaultDrag = null;
      let folderTransition, folderDrag, previewTimer, previewAnchor;
      let columns = 1;
      const inventoryPane = $('pane-vault');
      mountInventoryView(inventoryPane);
      const board = $('vault-grid');
      const gridLayer = $('grid-layer');
      const itemsLayer = $('items-layer');
      const folderPreview = $('vault-folder-preview');
      const cell = document.createElement('div');
      cell.className = 'inventory-cell grid-cell';
      gridLayer.append(cell);
      cell.hidden = true;
      let storedSlots;
      try { storedSlots = JSON.parse(localStorage.getItem('capri.inventory.slots') || '{}'); } catch {}
      const slots = new Map(Object.entries(storedSlots || {}));
      const slotKey = card => JSON.stringify([activeFolderId,card.dataset.entry]);
      const cards = () => [...itemsLayer.querySelectorAll(':scope > [data-entry]')];
      let rowHeight = 128, gridGap = 10;

      function drawInventoryCells(lastSlot) {
        const rows = Math.max(1, Math.floor(board.clientHeight/rowHeight), Math.floor(lastSlot/columns)+1);
        const count = rows*columns;
        while (gridLayer.childElementCount-1 < count) {
          const box = document.createElement('div');
          box.className = 'grid-cell';
          gridLayer.append(box);
        }
        while (gridLayer.childElementCount-1 > count) gridLayer.lastElementChild.remove();
      }

      function layoutCards(source, target, preview = false, ids = vaultDrag?.ids) {
        if(desktopFolder)return;
        const moving = new Map();
        if(source){
          moving.set(source,target);
          if(ids?.length>1)for(const card of cards().sort((a,b)=>a.dataset.slot-b.dataset.slot)){
            if(card!==source && ids.includes(card.dataset.chipId))moving.set(card,target+moving.size);
          }
        }
        const used = new Set();
        let last = 0;
        const entries = cards().map(card => {
          const saved = controls.focus ? 0 : source ? Number(card.dataset.slot) : slots.get(slotKey(card));
          const preferred = moving.get(card) ?? saved;
          return {card, preferred: Number.isInteger(preferred) && preferred >= 0 && preferred <= 5000 ? preferred : Infinity};
        });
        entries.sort((a,b)=>Number(moving.has(b.card))-Number(moving.has(a.card)) || a.preferred-b.preferred);
        const cursors = new Map();
        for (const {card,preferred} of entries) {
          const w = controls.focus && !card.dataset.focusCols ? columns :
            Math.min(columns,Number(card.dataset.focusCols || card.dataset.cols)||1);
          const h = Number(card.dataset.rows)||1;
          const size = w+'x'+h;
          let slot = preferred === Infinity ? cursors.get(size)||0 : preferred;
          slot -= Math.max(0,slot%columns+w-columns);
          const offsets = Array.from({length:w*h},(_,i)=>Math.floor(i/w)*columns+i%w);
          while (slot%columns+w>columns || offsets.some(offset=>used.has(slot+offset))) slot++;
          if (preferred === Infinity) cursors.set(size,slot+1);
          for (const offset of offsets) used.add(slot+offset);
          last = Math.max(last,slot+offsets.at(-1));
          if (!preview) {
            card.dataset.slot = slot;
            if (source) slots.set(slotKey(card),slot);
          }
          if (!preview || card!==source || card===folderDrag) card.style.gridArea =
            (Math.floor(slot/columns)+1)+' / '+(slot%columns+1)+' / span '+h+' / span '+w;
        }
        drawInventoryCells(last);
      }
      function placeCards() { layoutCards(); }

      new ResizeObserver(() => requestAnimationFrame(() => {
        if (desktopFolder || !board.clientWidth) return;
        const metrics = getComputedStyle(inventoryPane);
        const gap = parseInt(metrics.getPropertyValue('--gap'),10) || 10;
        gridGap = gap;
        rowHeight = (parseInt(metrics.getPropertyValue('--cell-h'),10) || 118) + gap;
        const width = (parseInt(metrics.getPropertyValue('--cell-w'),10) || 108) + gap;
        columns = Math.max(1,Math.floor((board.clientWidth+gap)/width));
        board.style.setProperty('--inventory-columns',columns);
        placeCards();
      })).observe(board);

      function dropSlot(event) {
        const rect = board.getBoundingClientRect();
        const x = Math.floor((event.clientX-rect.left)*columns/Math.max(1,board.clientWidth+gridGap));
        const y = Math.max(0,Math.floor((event.clientY-rect.top+board.scrollTop)/rowHeight));
        return Math.min(5000,y*columns+Math.max(0,Math.min(columns-1,x)));
      }

      function saveSlot(source, slot, ids) {
        if (!source?.isConnected) return;
        const previous = positions(board,'#items-layer > .v-card-wrap');
        layoutCards(source,slot,false,ids);
        try { localStorage.setItem('capri.inventory.slots',JSON.stringify(Object.fromEntries(slots))); } catch {}
        placeCards();
        animatePositions(board,'#items-layer > .v-card-wrap',previous);
      }

      let lastShift;
      function previewSlot(source, slot) {
        if (!source?.isConnected || lastShift === slot) return;
        lastShift = slot;
        const previous = positions(board,'#items-layer > .v-card-wrap');
        layoutCards(source,slot,true);
        animatePositions(board,'#items-layer > .v-card-wrap',previous,260);
      }

      function restoreSlots() {
        if (lastShift === undefined) return;
        lastShift = undefined;
        const previous = positions(board,'#items-layer > .v-card-wrap');
        placeCards();
        animatePositions(board,'#items-layer > .v-card-wrap',previous,260);
      }

      function dragBoard(active) {
        closeFolderPreview();
        board.classList.toggle('is-inventory-dragging',active);
        if (!active) {
          restoreSlots();
          cell.hidden = true;
          board.querySelectorAll('.is-vault-drop-folder').forEach(el=>el.classList.remove('is-vault-drop-folder'));
        }
      }

      function closeFolderPreview() {
        clearTimeout(previewTimer);
        previewAnchor?.classList.remove('folder-open');
        folderPreview.classList.remove('visible');
        previewAnchor = null;
        if (folderPreview.matches(':popover-open')) folderPreview.hidePopover();
      }
      function closePreviewSoon() {
        clearTimeout(previewTimer);
        previewTimer = setTimeout(closeFolderPreview,230);
      }
      folderPreview.onpointerenter = () => clearTimeout(previewTimer);
      folderPreview.onpointerleave = closePreviewSoon;
      board.addEventListener('scroll',closeFolderPreview);
      window.addEventListener('resize',closeFolderPreview);

      const isVideo = file => /\.(?:mp4|webm|mov|mkv|avi|wmv|m4v)$/i.test(file.name);
      const videoSource = id => 'capri://app/__inventory-media/' + encodeURIComponent(id);
      const isPhoto = file => file.kind === 'media' && !isVideo(file);
      const isEditable = file => !file.directory && /\.(?:txt|md|log|csv|json|ya?ml|ini|xml|toml)$/i.test(file.name);
      const isLink = file => !file.directory && (file.kind==='link' || ['URL','LNK'].includes(file.ext));
      function fileIcon(file) {
        if (file.directory) return 'folder';
        if (isLink(file)) return 'link';
        if (['LNK','URL','EXE'].includes(file.ext)) return 'app-window';
        return file.kind==='text'?'file-text':file.kind==='link'?'link':'file';
      }

      function inventoryFileVisual(file) {
        if (isLink(file)) return '<div class="icon-box link-icon"><i data-lucide="link"></i></div>';
        const media = isPhoto(file) || isVideo(file);
        const shortcut = ['LNK','URL'].includes(file.ext);
        const document = !media && !shortcut && !file.directory && file.ext !== 'EXE';
        const tag = ['ZIP','7Z','RAR'].includes(file.ext) ? '#F59E0B'
          : ['JSON','PY','JS','HTML','CSS'].includes(file.ext) ? '#38BDF8' : '#A48FA2';
        const fallback = document
          ? `<svg width="44" height="50" viewBox="0 0 44 50" aria-hidden="true">
            <path d="M2 2H30L42 14V48H2Z" fill="#171024" stroke="#3d286b" stroke-width="1.5"/>
            <path d="M30 2V14H42" fill="#221836" stroke="#3d286b" stroke-width="1.5"/>
            <rect x="6" y="27" width="32" height="13" fill="${tag}"/>
            <text x="22" y="36.5" text-anchor="middle" font-family="monospace" font-size="8.5" font-weight="700" fill="#07050B">${escape(file.ext)}</text>
          </svg>`
          : `<i data-lucide="${fileIcon(file)}"></i>`;
        const badge = isVideo(file) ? '<span class="video-play-simple" aria-hidden="true">▶</span>'
          : shortcut ? '<span class="shortcut-badge" aria-hidden="true">↗</span>' : '';
        return `<div class="icon-box"><div class="file-visual ${media?'thumb-normal':'icon-normal'}" data-preview="${file.id}">${fallback}</div>${badge}</div>`;
      }

      function showFolderPreview(folder, card) {
        if (vaultDrag || folderDrag || !card.isConnected) return;
        closeFolderPreview();
        previewAnchor = card;
        card.classList.add('folder-open');
        sfx.click();
        const title = $('popup-title'), items = $('popup-list');
        const contents = chips.filter(file=>file.folderId===folder.id);
        const gridCols = Math.min(Math.max(2,columns),5);
        const usedSlots = new Set();
        const popupSlots = new Map();
        const widthFor=file=>isLink(file)?2:1;
        const fits=(file,slot)=>slot%gridCols+widthFor(file)<=gridCols && Array.from({length:widthFor(file)},(_,i)=>slot+i).every(i=>!usedSlots.has(i));
        const reserve=(file,slot)=>{
          popupSlots.set(file.id,slot);
          for(let i=0;i<widthFor(file);i++)usedSlots.add(slot+i);
        };
        for (const file of contents) {
          const slot = slots.get(JSON.stringify([folder.id,file.id]));
          if (!Number.isInteger(slot) || slot<0 || slot>5000 || !fits(file,slot)) continue;
          reserve(file,slot);
        }
        let nextSlot = 0;
        for (const file of contents) {
          if (popupSlots.has(file.id)) continue;
          while (!fits(file,nextSlot)) nextSlot++;
          reserve(file,nextSlot);
        }
        contents.sort((a,b)=>popupSlots.get(a.id)-popupSlots.get(b.id));
        const count = contents.length;
        title.textContent = folder.name;
        title.onclick = () => navigate(folder.id);
        $('popup-meta').textContent = count + ' ' + ({one:tx('элемент'),few:tx('элемента'),many:tx('элементов')}[new Intl.PluralRules(document.documentElement.lang).select(count)] || tx('элемента'));
        items.classList.add('is-grid');
        items.style.setProperty('--pop-cols',gridCols);
        items.replaceChildren();
        for (const [index,file] of contents.entries()) {
          const button = document.createElement('button');
          button.type = 'button';
          const link=isLink(file);
          button.className = 'popup-tile'+(link?' popup-link':'');
          const slot = popupSlots.get(file.id);
          button.dataset.slot = slot;
          button.style.gridArea = `${Math.floor(slot/gridCols)+1} / ${slot%gridCols+1} / span 1 / span ${widthFor(file)}`;
          button.style.animationDelay = Math.min(index,16)*20+'ms';
          button.title = file.name;
          const name = escape(link&&file.text?file.text:file.name);
          const icon = `<i data-lucide="${fileIcon(file)}"></i>`;
          button.innerHTML = `<span class="popup-tile-thumb">${icon}</span><span class="popup-tile-name">${name}</span>`;
          button.onclick = () => { closeFolderPreview(); run(()=>isPhoto(file)||isVideo(file)||isEditable(file) ? preview(file.id,contents) : action('open',{id:file.id})); };
          button.draggable = true;
          button.ondragstart = event => startFileDrag(event,file,null);
          button.oncontextmenu = event => { closeFolderPreview(); itemMenu(event,file.id); };
          items.append(button);
          if(!link)enqueuePreview(button.firstElementChild,file.id);
        }
        if (!count) {
          const empty=document.createElement('div');
          empty.className='popup-empty';
          empty.textContent=tx('Папка пуста — перетащите сюда файл');
          items.append(empty);
        }
        icons(folderPreview);
        folderPreview.style.width = Math.min(innerWidth-24,gridCols*100+24)+'px';
        folderPreview.showPopover();
        const rect = card.getBoundingClientRect();
        const width = folderPreview.offsetWidth, height = folderPreview.offsetHeight;
        const above = rect.top-height-10;
        const below = above<12;
        folderPreview.style.left = Math.max(12,Math.min(rect.left+(rect.width-width)/2,innerWidth-width-12))+'px';
        folderPreview.style.top = Math.max(8,Math.min(innerHeight-height-8,below?rect.bottom+8:above))+'px';
        folderPreview.classList.toggle('open-below',below);
        folderPreview.classList.add('visible');
      }

      function fileSize(file) {
        const bytes = Number(file.bytes)||0;
        if (bytes<1024) return bytes+' '+tx('Б');
        const power = Math.min(3,Math.floor(Math.log(bytes)/Math.log(1024)));
        return (bytes/1024**power).toLocaleString(document.documentElement.lang,{maximumFractionDigits:1})+' '+[tx('Б'),tx('КБ'),tx('МБ'),tx('ГБ')][power];
      }

      const accent = id => localStorage.getItem('capri.folder.color.'+id) ||
        ['#f51657','#38bdf8','#6e2bff','#f59e0b','#26ff7a'][Math.max(0,folders.findIndex(f=>f.id===id)-1)%5];
      const controls = inventoryControls(inventoryPane,{
        desktopFolder,
        revealFolder: frame => {
          revealContent(frame);
          sfx.tone(320,480,.09,.11,'sine');
        },
        navigate, importFiles:()=>run(()=>importPaths(false)),
        addShortcut:()=>run(async()=>{
          const result = await action('addShortcut');
          if (result.tab && activeFolderId && !desktopFolder) navigate(null);
        }),
        create:async()=>{
          let number = 1;
          const names = new Set(folders.map(f=>f.name.toLowerCase()));
          while(names.has('папка '+number))number++;
          const result = await run(()=>action('createTab',{name:'Папка '+number}));
          return result?.tab;
        },
        media:file=>isPhoto(file)||isVideo(file)||['MP3','WAV','FLAC','OGG'].includes(file.ext),
        accent, size:fileSize,
        drop:(item,id)=>{
          item.ondragover=allowVaultDrop;
          item.ondrop=e=>{if(!folderDrag)dropVault(e,id,true);};
          item.oncontextmenu=e=>folderMenu(e,id);
        }
      });
      function folderTile(folder) {
        const wrap = document.createElement('div');
        wrap.className = 'v-card-wrap inventory-folder';
        wrap.dataset.entry = 'folder:'+folder.id;
        const key = (desktopFolder?'capri.float.':'capri.window.')+folder.id;
        const focused = controls.focus === folder.id;
        let prefs = {};
        try { prefs = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
        if (desktopFolder) prefs.fold=innerHeight<=48;
        else if (focused) prefs.fold=false;
        wrap.dataset.colorFolder = folder.id;
        wrap.style.setProperty('--w-accent',accent(folder.id));
        const files = chips.filter(file=>file.folderId===folder.id && (controls.matches(folder.name)||(controls.matches(file.name)||isLink(file)&&controls.matches(file.text||''))));
        files.sort((a,b)=>(slots.get(JSON.stringify([folder.id,a.id]))??Infinity)-(slots.get(JSON.stringify([folder.id,b.id]))??Infinity));
        wrap.innerHTML = `<div class="vault-window deskbox-widget">
          <div class="vw-head widget-header" tabindex="0">
            <div class="widget-title-group">
              <div class="widget-grip" aria-hidden="true">${'<span></span>'.repeat(6)}</div>
              <span class="widget-title" title="${escape(folder.linkedPath || tx('Двойной клик — переименовать'))}">${folder.linkedPath ? '↗ ' : ''}${escape(folder.name)}</span>
              <span class="widget-count">${files.length}</span>
            </div>
            <div class="widget-actions">
              <button class="w-icon-btn" data-view><i></i><i></i><i></i><i></i></button>
              <button class="w-icon-btn" title="${tx('Свернуть / развернуть')}" data-fold></button>
            </div>
          </div>
          <div class="vw-files widget-body"></div><div class="vw-grip" title="${tx('Изменить размер')}"></div></div>`;
        const card = wrap.querySelector('.vw-head');
        card.querySelector('.widget-title').before(controls.colorPicker(folder.id));
        if (desktopFolder || folder.linkedPath || !chips.some(file=>file.folderId===folder.id)) {
          const remove = document.createElement('button');
          remove.title = desktopFolder ? tx('Закрыть виджет') : folder.linkedPath ? tx('Убрать ссылку') : tx('Удалить пустой виджет');
          remove.textContent = '×';
          remove.onclick = () => desktopFolder?controlWindow('close'):run(()=>action('deleteTab',{id:folder.id}));
          remove.className='w-icon-btn danger';
          card.querySelector('.widget-actions').append(remove);
        }
        const body = wrap.querySelector('.vw-files');
        const grip = wrap.querySelector('.vw-grip');
        const view = card.querySelector('[data-view]');
        const fold = card.querySelector('[data-fold]');
        function applySize() {
          wrap.dataset.cols = Math.min(12,Math.max(2,Number(prefs.width)||3));
          if (focused && prefs.focusWidth) wrap.dataset.focusCols = Math.min(12,Math.max(2,Number(prefs.focusWidth)||2));
          wrap.dataset.rows = prefs.fold ? 1 : Math.min(8,Math.max(2,Number(prefs.height)||2));
          body.classList.toggle('as-list',!!prefs.list);
          body.hidden = grip.hidden = !!prefs.fold;
          wrap.classList.toggle('folded',!!prefs.fold);
          view.classList.toggle('list-mode',!!prefs.list);
          view.title = prefs.list ? tx('Показать сеткой') : tx('Показать списком');
          view.setAttribute('aria-label',view.title);
          body.classList.toggle('items-list',!!prefs.list);
          body.classList.toggle('items-grid',!prefs.list);
          for (const tile of body.querySelectorAll('.desk-item')) {
            tile.classList.toggle('w-tile',!prefs.list);
            tile.classList.toggle('w-row',!!prefs.list);
          }
          fold.textContent = prefs.fold ? '+' : '−';
        }
        function update() {
          const before = positions(board,'#items-layer > .v-card-wrap');
          applySize();
          placeCards();
          animatePositions(board,'#items-layer > .v-card-wrap',before);
          try { localStorage.setItem(key,JSON.stringify(prefs)); } catch {}
        }
        files.forEach(file=>{
          const tile = fileTile(file,files);
          const article = tile.firstElementChild;
          const tag = document.createElement('span');
          tag.className = 'w-tile-ext';
          tag.textContent = file.ext;
          article.append(tag);
          const label = article.querySelector('.item-label');
          label.classList.add('w-tile-name');
          const size = document.createElement('span');
          size.className = 'w-row-sub';
          size.textContent = fileSize(file);
          label.append(size);
          body.append(tile);
        });
        if (!files.length) body.textContent = tx('Перетащите файлы сюда');
        applySize();
        view.onclick = () => {
          prefs.list=!prefs.list;
          sfx.tone(390,460,.06,.085,'sine');
          update();
          if (document.documentElement.dataset.motion!=='reduced' && !matchMedia('(prefers-reduced-motion: reduce)').matches)
            body.animate([{opacity:.35,translate:'0 4px'},{opacity:1,translate:'0 0'}],{duration:190,easing:'ease-out'});
        };
        fold.onclick = async () => {
          if(desktopFolder && resizing)return;
          prefs.fold=!prefs.fold;
          if(desktopFolder && prefs.fold)await resizeFloating(false);
          update();
          if(desktopFolder && !prefs.fold)await resizeFloating(true);
          sfx.tone(prefs.fold?430:320,prefs.fold?320:430,.085,.1,'sine');
        };
        grip.onpointerdown = e => {
          if(e.button!==0 || prefs.fold)return;
          e.stopPropagation();
          e.preventDefault();
          grip.classList.add('resizing');
          grip.setPointerCapture(e.pointerId);
          const width = Math.min(columns,focused ? Number(wrap.dataset.focusCols)||columns : +wrap.dataset.cols);
          const height = +wrap.dataset.rows;
          grip.onpointermove = move => {
            const w = Math.max(2,Math.min(columns,12,width+Math.round((move.clientX-e.clientX)*columns/(board.clientWidth+gridGap))));
            const h = Math.max(2,Math.min(8,height+Math.round((move.clientY-e.clientY)/rowHeight)));
            const currentWidth = focused ? Number(wrap.dataset.focusCols)||columns : +wrap.dataset.cols;
            if (w===currentWidth && h===+wrap.dataset.rows) return;
            if (w!==currentWidth) prefs[focused?'focusWidth':'width']=w;
            prefs.height=h;
            update();
          };
          grip.onlostpointercapture = () => { grip.onpointermove=null; grip.classList.remove('resizing'); };
        };

        card.title = embedded ? folder.name+tx(' · Потяните за заголовок, чтобы вынести на рабочий стол') : folder.name;
        card.onclick = event => { if (!event.target.closest('button,input')) {selectInventoryItem(event,wrap);sfx.tone(430,430,.055,.12,'sine');} };
        card.ondblclick = event => {
          if (event.target.closest('button,input')) return;
          const title = card.querySelector('.widget-title');
          const input = document.createElement('input');
          input.className='widget-title-input';
          input.value=folder.name;
          input.setAttribute('aria-label',tx('Имя папки'));
          card.draggable=false;
          title.replaceWith(input);
          input.onkeydown = e => {
            e.stopPropagation();
            if(e.key==='Escape')input.value=folder.name;
            if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();finishRename();}
          };
          const finishRename=()=>{
            input.onblur=null;
            const name=input.value.trim();
            input.replaceWith(title);

            if(name && name!==folder.name)run(()=>action('renameTab',{id:folder.id,name}));
          };
          input.onblur=finishRename;
          input.focus();input.select();
        };
        card.onkeydown = event => {if(!desktopFolder && event.target===card && event.key==='Enter'){event.preventDefault();event.stopPropagation();navigate(folder.id);}};
        card.oncontextmenu = event => desktopFolder ? windowFrameMenu(event) : folderMenu(event,folder.id);
        card.onpointerdown = down => {
          if (focused || down.button!==0 || down.target.closest('button,input') || folderDrag) return;
          const start = wrap.getBoundingClientRect();
          const grabX = down.clientX-start.left, grabY = down.clientY-start.top;
          let probing=false, exported=false, outside=false, previewTimer;
          const boundsAt=e=>({x:Math.round(e.screenX-grabX),y:Math.round(e.screenY-grabY),width:start.width,height:start.height});
          const hidePreview=()=>{
            if(!previewTimer)return;
            clearInterval(previewTimer);
            previewTimer=null;
            host.widgetDetachPreview('hide');
          };
          const cancel=()=>card.onpointercancel?.({pointerId:down.pointerId,type:'pointercancel'});
          window.addEventListener('blur',cancel);
          document.addEventListener('lostpointercapture',lost,true);
          function lost(e){if(e.pointerId===down.pointerId)cancel();}
          const out=e=>e.clientX<0||e.clientY<0||e.clientX>=innerWidth||e.clientY>=innerHeight;
          card.setPointerCapture(down.pointerId);
          card.onpointermove = move => {
            if(move.pointerId!==down.pointerId)return;
            if(!folderDrag && Math.hypot(move.clientX-down.clientX,move.clientY-down.clientY)<4)return;
            if(!folderDrag){
              folderDrag=wrap;
              wrap.classList.add('moving-folder');
              dragBoard(true);
            }
            outside=out(move);
            if(outside){
              restoreSlots();
              // The header places a widget even when the path crosses other apps.
              // The dotted grip still starts a native Explorer drag.
              if(embedded){
                const rect=boundsAt(move);
                const preview=()=>host.widgetDetachPreview('move','folder',rect);
                preview();
                clearInterval(previewTimer);
                previewTimer=setInterval(preview,1200);
                return;
              }
              if(!folder.linkedPath && !probing && !exported){
                probing=true;
                host.action('folderTarget',{}).then(target=>{
                  if(!outside || folderDrag!==wrap || !target.ok || target.desktop)return;
                  exported=true;
                  host.drag({folderId:folder.id});
                  if(card.hasPointerCapture(down.pointerId))card.releasePointerCapture(down.pointerId);
                }).finally(()=>{probing=false;});
              }
              return;
            }
            hidePreview();
            const bounds=board.getBoundingClientRect();
            if(move.clientY<bounds.top+24)board.scrollTop-=14;
            else if(move.clientY>bounds.bottom-24)board.scrollTop+=14;
            const step=(board.clientWidth+gridGap)/columns;
            const col=Math.max(0,Math.min(columns-Math.min(columns,+wrap.dataset.cols),Math.round((move.clientX-bounds.left-grabX)/step)));
            const row=Math.max(0,Math.round((move.clientY-bounds.top+board.scrollTop-grabY)/rowHeight));
            previewSlot(wrap,Math.min(5000,row*columns+col));
          };
          card.onpointerup=card.onpointercancel=card.onlostpointercapture=end=>{
            if(end.pointerId!==down.pointerId)return;
            window.removeEventListener('blur',cancel);
            document.removeEventListener('lostpointercapture',lost,true);
            hidePreview();
            card.onpointermove=card.onpointerup=card.onpointercancel=card.onlostpointercapture=null;
            if(folderDrag!==wrap)return;
            outside=false;
            if(end.type==='pointerup' && out(end) && !exported){
              const rect=boundsAt(end);
              run(async()=>{
                if(embedded)return action('desktopFolder',{id:folder.id,...rect});
                const target=await host.action('folderTarget',{});
                if(target.desktop)await action('desktopFolder',{id:folder.id,...rect});
                else toast(tx('Для переноса в Проводник потяните за точки слева от названия'));
              });
            } else if(!exported && end.type==='pointerup' && lastShift!==undefined){
              saveSlot(wrap,lastShift);
              lastShift=undefined;
            }
            wrap.classList.remove('moving-folder');
            folderDrag=null;
            dragBoard(false);
          };
        };
        if(desktopFolder)wireWidgetDrag(wrap,{},board,card);
        const handle=card.querySelector('.widget-grip');
        if (!folder.linkedPath) {
          handle.title=tx('Перетащить папку в Проводник');
          handle.draggable=true;
          handle.onpointerdown=e=>e.stopPropagation();
          handle.ondragstart=e=>{e.preventDefault();e.stopPropagation();host.drag({folderId:folder.id});};
        }
        wrap.ondragover = event => {
          if (!allowVaultDrop(event)) return;
          wrap.classList.add('is-vault-drop-folder');
          cell.hidden = true;
          restoreSlots();
          event.stopPropagation();
        };
        wrap.ondragleave = () => wrap.classList.remove('is-vault-drop-folder');
        wrap.ondrop = event => {
          if (folderDrag) return;
          event.stopPropagation();
          wrap.classList.remove('is-vault-drop-folder');
          dropVault(event,folder.id,true);
        };
        return wrap;
      }
      let anchor=null, history=[null], historyIndex=0, undoId=null;
      function navigate(id, push = true, direction = 1, switching = false) {
        closeFolderPreview();
        const changed = activeFolderId !== id;
        activeFolderId = id;
        selection.clear();
        anchor = null;
        if (push && changed) {
          history = history.slice(0, historyIndex + 1);
          history.push(id);
          historyIndex++;
        }
        renderVault(!changed && !switching);
        if (!changed && !switching) return;
        const opened=itemsLayer.querySelector('.vault-window');
        if (opened && controls.focus) revealContent(opened);
        sfx.tone(430,430,.055,.12,'sine');
        const grid = $('vault-grid');
        grid.scrollTop = 0;
        folderTransition?.cancel();
        if (document.documentElement.dataset.motion === 'reduced' ||
            matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        folderTransition = grid.animate(
          [{opacity: .3, translate: (12 * direction) + 'px 0'}, {opacity: 1, translate: '0 0'}],
          {duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)'}
        );
      }
      const vaultMenus = ['file-menu'];
      const closingMenus = new WeakMap();
      function hideVaultMenu(el) {
        if (el.hidden || closingMenus.has(el)) return;
        el.style.pointerEvents = 'none';
        const finish = () => { if(el.matches(':popover-open'))el.hidePopover(); el.hidden = true; el.style.pointerEvents = ''; closingMenus.delete(el); };
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
        el.getAnimations().forEach(a => a.cancel());
        const animation = el.animate([{opacity:1,transform:'none'}, {opacity:0,transform:'translateY(-6px) scale(.98)'}], {duration:130,easing:'ease-in'});
        closingMenus.set(el, animation);
        animation.onfinish = finish;
      }
      function animateMenu(el) {
        vaultMenus.forEach(id => { if ($(id) !== el) hideVaultMenu($(id)); });
        closingMenus.get(el)?.cancel(); closingMenus.delete(el);
        el.style.pointerEvents = ''; el.hidden = false;
        el.popover='manual';el.classList.add('capri-popup-surface');el.showPopover();
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        el.getAnimations().forEach(a => a.cancel());
        el.animate([{opacity:0,transform:'translateY(-8px) scale(.98)'},{opacity:1,transform:'none'}],{duration:180,easing:'cubic-bezier(.16,1,.3,1)'});
      }
      window.addEventListener('resize',()=>vaultMenus.forEach(id=>hideVaultMenu($(id))));
      $('pane-vault').addEventListener('scroll',()=>vaultMenus.forEach(id=>hideVaultMenu($(id))),true);
      function menu(event,entries){
        event.preventDefault();event.stopPropagation();const el=$('file-menu');el.replaceChildren();
        document.body.append(el);
        document.querySelectorAll('.context-menu:popover-open').forEach(other=>other.hidePopover());
        for(const [label,icon,fn,disabled] of entries){const b=document.createElement('button');b.className='ctx-btn';b.disabled=!!disabled;b.innerHTML=`<i data-lucide="${icon}"></i><span>${escape(label)}</span>`;b.onclick=()=>{hideVaultMenu(el);run(fn);};el.append(b);}
        el.hidden=false;animateMenu(el);icons();el.style.left=Math.max(4,Math.min(event.clientX,innerWidth-el.offsetWidth-8))+'px';el.style.top=Math.max(4,Math.min(event.clientY,innerHeight-el.offsetHeight-8))+'px';
      }
      function selectedAction(name,id,extra={}){return action(name,{id,ids:selection.has(id)?[...selection]:[id],...extra}).then(result=>{if(name==='cut'){cut.clear();(selection.has(id)?[...selection]:[id]).forEach(i=>cut.add(i));renderVault();}return result;});}
      async function editItem(id,folder=false){const item=(folder?folders:chips).find(c=>c.id===id);const name=await ask(tx('Переименовать'),item.name);if(name)await action(folder?'renameTab':'rename',{id,name});}
      function itemMenu(e,id){menu(e,[
        [tx('Просмотр'),'eye',()=>preview(id)],[tx('Открыть'),'external-link',()=>action('open',{id})],[tx('В чат'),'message-square',()=>action('take',{id})],
        [tx('Копировать'),'copy',()=>selectedAction('copy',id)],[tx('Вырезать'),'scissors',()=>selectedAction('cut',id)],[tx('Переименовать'),'pencil',()=>editItem(id)],
        [tx('Показать в Проводнике'),'folder-open',()=>action('reveal',{id})],[tx('На рабочий стол'),'monitor',()=>selectedAction('desktop',id)],
        [tx('Переместить в папку на диске…'),'folder-output',()=>selectedAction('moveToDirectory',id)],
        [tx('Удалить'),'trash-2',()=>selectedAction('delete',id)]
      ]);}
      function folderMenu(e,id){const linked = folders.find(folder=>folder.id===id)?.linkedPath; menu(e,[...(desktopFolder?[
        [tx('Закрыть виджет'),'x',()=>controlWindow('close')]
      ]:[
        [tx('Открыть'),'folder-open',()=>navigate(id)],
        [tx('На рабочий стол'),'monitor',()=>action('desktopFolder',{id,x:e.screenX,y:e.screenY,width:400,height:300})]
      ]),[linked?tx('Переименовать ссылку'):tx('Переименовать'),'pencil',()=>editItem(id,true)],[tx('Показать в Проводнике'),'folder-open',()=>action('folder',{tabId:id})],[linked?tx('Убрать ссылку'):tx('Удалить папку · файлы перейдут в основную'),'trash-2',()=>action('deleteTab',{id}),folders.length<=1]]);}
      function syncSelection() {
        const valid = new Set([...itemsLayer.querySelectorAll('[data-entry]')].map(card=>card.dataset.entry));
        for (const id of selection) if (!valid.has(id)) selection.delete(id);
        for (const card of itemsLayer.querySelectorAll('[data-entry]')) {
          const selected = selection.has(card.dataset.entry);
          card.classList.toggle('is-selected',selected);
          card.classList.toggle('is-cut',cut.has(card.dataset.entry));
          card.firstElementChild.setAttribute('aria-selected',String(selected));
        }
        const fileCount = cards().filter(card=>card.dataset.chipId).length;
        const folderCount = cards().length-fileCount;
        const number = (count,words) => count+' '+words[new Intl.PluralRules(document.documentElement.lang).select(count)];
        const parts = [number(fileCount,{one:tx('файл'),few:tx('файла'),many:tx('файлов'),other:tx('файла')})];
        if (folderCount) parts.push(number(folderCount,{one:tx('папка'),few:tx('папки'),many:tx('папок'),other:tx('папки')}));
        if (selection.size) parts.push(tx('выбрано ')+selection.size);
        $('inventory-count').textContent = parts.join(' · ');
      }

      function selectInventoryItem(event,card) {
        const id = card.dataset.entry;
        if (event.shiftKey && anchor) {
          const ordered = [...card.parentElement.children].sort((a,b)=>Number(a.dataset.slot)-Number(b.dataset.slot));
          const from = ordered.findIndex(item=>item.dataset.entry===anchor);
          const to = ordered.indexOf(card);
          if (!event.ctrlKey && !event.metaKey) selection.clear();
          for (const item of ordered.slice(Math.max(0,Math.min(from,to)),Math.max(from,to)+1)) selection.add(item.dataset.entry);
        } else if (event.ctrlKey || event.metaKey) {
          if (selection.has(id)) selection.delete(id);
          else selection.add(id);
        } else {
          selection.clear();
          selection.add(id);
        }
        anchor = id;
        syncSelection();
      }

      function renderInventoryNavigation() {
        $('inventory-back').disabled = historyIndex<=0;
        $('inventory-root').disabled = !activeFolderId;
        const path = $('inventory-path');
        path.replaceChildren();
        const ancestors = [];
        const seen = new Set();
        let folder = getFolder(activeFolderId);
        while (folder && !seen.has(folder.id)) {
          seen.add(folder.id);
          ancestors.unshift(folder);
          folder = getFolder(folder.parentId);
        }
        for (const entry of [{id:null,name:folders.find(folder=>folder.id==='main')?.name || 'Capri-chip'},...ancestors]) {
          const button = document.createElement('button');
          button.type='button';
          button.textContent=entry.name;
          button.onclick=()=>navigate(entry.id,true,-1);
          if (entry.id===activeFolderId) button.setAttribute('aria-current','page');
          path.append(button);
        }
      }
      $('inventory-back').onclick = () => {if(historyIndex>0)navigate(history[--historyIndex],false,-1);};
      $('inventory-root').onclick = () => navigate(null,true,-1);

      const previewQueue=[];let previewWorkers=0;
      function enqueuePreview(el,id){previewQueue.push({el,id});pumpPreviews();}
      function decodeVideoThumbnail(id) {
        return new Promise(resolve => {
          const video = document.createElement('video');
          const finish = (url = '') => {
            clearTimeout(timeout);
            video.onloadeddata = video.onerror = null;
            video.removeAttribute('src');
            video.load();
            resolve(url);
          };
          const timeout = setTimeout(finish, 5000);
          video.preload = 'auto';
          video.muted = true;
          video.onloadeddata = () => {
            const { videoWidth, videoHeight } = video;
            if (!videoWidth || !videoHeight) { finish(); return; }
            try {
              const canvas = document.createElement('canvas');
              const scale = Math.min(1, 320 / Math.max(videoWidth, videoHeight));
              canvas.width = Math.max(1, Math.round(videoWidth * scale));
              canvas.height = Math.max(1, Math.round(videoHeight * scale));
              canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
              finish(canvas.toDataURL('image/jpeg', 0.85));
            } catch { finish(); }
          };
          video.onerror = () => finish();
          video.src = videoSource(id);
        });
      }
      async function loadThumbnail(id) {
        const url = await host.preview(id).catch(() => '');
        if (url) return url;
        const file = chips.find(item => item.id === id);
        return file && isVideo(file) ? decodeVideoThumbnail(id) : '';
      }
      async function pumpPreviews(){
        while(previewWorkers<2 && previewQueue.length){const {el,id}=previewQueue.shift();if(!el.isConnected)continue;previewWorkers++;
          (async()=>{try{if(!previewCache.has(id)){if(previewCache.size>200)previewCache.delete(previewCache.keys().next().value);previewCache.set(id,loadThumbnail(id));}let url=await previewCache.get(id);if(!url){const icon=await host.action('icon',{id});url=icon?.url;}if(el.isConnected && url?.startsWith('data:image/')){const img=new Image();img.alt='';img.draggable=false;img.decoding='async';img.src=url;el.replaceChildren(img);}}catch(error){if(el.isConnected)el.title=error.message;}finally{previewWorkers--;pumpPreviews();}})();
        }
      }
      const mediaObserver=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{if(isIntersecting){mediaObserver.unobserve(target);enqueuePreview(target,target.dataset.preview);}}),{rootMargin:'100px'});
      let previewVersion = 0;
      async function preview(id, entries) {
        const file = chips.find(item=>item.id===id);
        if (!file) return;
        entries ??= chips.filter(item=>item.folderId===file.folderId);
        const version = ++previewVersion;
        $('preview-format').textContent=file.ext||'—';
        $('preview-folder').textContent=folders.find(f=>f.id===file.folderId)?.name||tx('Хранилище');
        const resolution=$('preview-resolution');
        resolution.textContent='—';
        const dimensions=({width,height})=>{
          if(version===previewVersion && width && height) resolution.textContent=width+' × '+height;
        };
        if(isPhoto(file))host.action('imageSize',{id}).then(dimensions).catch(()=>{});
        const dialog = $('file-preview'), box = $('preview-content');
        $('preview-title').textContent = file.name;
        $('media-badge').textContent = file.ext;
        $('media-badge').classList.toggle('video',isVideo(file));
        $('media-sub').textContent = fileSize(file);
        $('media-video-bar').hidden = !isVideo(file);
        box.classList.toggle('is-text-preview',isEditable(file));
        box.classList.toggle('is-file-info',!isPhoto(file)&&!isVideo(file)&&!isEditable(file));
        releasePreviewVideo();
        box.replaceChildren();
        dialog.classList.remove('cinema');
        $('preview-open').onclick = () => run(()=>action('open',{id,system:true}));
        $('preview-fix').hidden = $('preview-save').hidden = true;
        const gallery = entries.filter(item=>isPhoto(item)||isVideo(item));
        const index = gallery.findIndex(item=>item.id===id);
        for (const [key,offset] of [['preview-prev',-1],['preview-next',1]]) {
          const button = $(key);
          button.hidden = index < 0 || gallery.length < 2;
          button.onclick = () => run(()=>preview(gallery[(index+offset+gallery.length)%gallery.length].id,gallery));
        }
        if (!dialog.open) dialog.showModal();
        if (isEditable(file)) {
          const reply = await host.action('readText',{id});
          if (version !== previewVersion || !dialog.open) return;
          if (!reply.ok) { box.textContent=reply.error; return; }
          const editor = document.createElement('textarea');
          editor.className = 'inventory-text';
          editor.setAttribute('aria-label',tx('Текст файла'));
          editor.value = reply.text;
          box.append(editor);
          $('preview-fix').hidden = $('preview-save').hidden = false;
          $('preview-fix').onclick = () => { editor.value=fixTextLocally(editor.value); editor.focus(); };
          $('preview-save').onclick = () => run(async()=>{
            await action('writeText',{id,text:editor.value});
            toast(tx('Текст сохранён'));
          });
        } else if (isVideo(file)) {
          const player = document.createElement('video');
          player.className = 'inventory-video';
          player.onloadedmetadata=()=>dimensions({width:player.videoWidth,height:player.videoHeight});
          wireVideoControls(player);
          player.preload = 'metadata';
          player.src = videoSource(id);
          box.append(player);
        } else if (!isPhoto(file)) {
          const info=document.createElement('div');
          info.className='inventory-file-info';
          info.innerHTML=inventoryFileVisual(file);
          const details=document.createElement('p');
          details.textContent=[file.name,fileSize(file)].filter(Boolean).join(' · ');
          info.append(details);
          box.append(info);
          icons(info);
        } else {
          const el=document.createElement('div');
          el.className='preview-image';
          box.append(el);
          enqueuePreview(el,id);
        }
      }
      function releasePreviewVideo() {
        const video=$('preview-content').querySelector('video');
        if(!video)return;
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
      let videoFullscreenBusy = false;
      let restoreVideoWindow = false;
      async function setVideoFullscreen(enabled) {
        const dialog = $('file-preview');
        if (videoFullscreenBusy) return;
        videoFullscreenBusy = true;
        try {
          if (embedded || !floating) {
            const resizeWindow = async expand => {
              if (embedded) return Boolean(await window.mf.expandWorkspace(expand));
              const result = await host.windowControl(expand ? 'video-expand' : 'video-restore');
              if (!result?.ok) throw Error(tx('Размер окна не изменён'));
              return true;
            };
            if (enabled) restoreVideoWindow = await resizeWindow(true);
            else if (restoreVideoWindow) { await resizeWindow(false); restoreVideoWindow = false; }
            dialog.classList.toggle('cinema', enabled && dialog.open);
            if (enabled && !dialog.open && restoreVideoWindow) {
              await resizeWindow(false);
              restoreVideoWindow = false;
            }
          } else if (enabled) {
            await dialog.requestFullscreen();
          } else if (document.fullscreenElement === dialog) {
            await document.exitFullscreen();
          }
          $('media-expand').setAttribute('aria-pressed', String(dialog.matches('.cinema,:fullscreen')));
        } catch { toast(tx('Не удалось изменить полноэкранный режим')); }
        finally { videoFullscreenBusy = false; }
      }

      function wireVideoControls(player) {
        const play = $('media-play-btn'), seek = $('media-seek'), fill = $('media-progress-fill'), time = $('media-time');
        const mute = $('media-mute'), volume = $('media-volume'), expand = $('media-expand');
        const dialog = $('file-preview');
        player.volume = Number(volume.value)/100;
        function sound() {
          const silent = player.muted || !player.volume;
          mute.title = silent ? tx('Включить звук') : tx('Выключить звук');
          mute.innerHTML = silent ? '<i data-lucide="volume-x"></i>' : '<i data-lucide="volume-2"></i>';
          icons(mute);
          volume.style.setProperty('--level',(silent ? 0 : player.volume*100)+'%');
        }
        mute.onclick = () => {
          if (!player.volume) {volume.value=50; player.volume=.5; player.muted=false;}
          else player.muted=!player.muted;
          sound();
        };
        volume.oninput = () => {player.muted=false;player.volume=Number(volume.value)/100;sound();};
        function resizeVideo() {
          const big = dialog.matches('.cinema,:fullscreen');
          expand.setAttribute('aria-pressed', String(big));
          expand.title = big ? tx('Уменьшить видео') : tx('Развернуть видео');
          expand.innerHTML = big ? '<i data-lucide="minimize"></i>' : '<i data-lucide="maximize"></i>';
          icons(expand);
        }
        dialog.onfullscreenchange = resizeVideo;
        expand.onclick = async () => {
          await setVideoFullscreen(!dialog.matches('.cinema,:fullscreen'));
          resizeVideo();
        };
        sound();resizeVideo();
        const stamp = seconds => [Math.floor(seconds/60),Math.floor(seconds%60)].map(n=>String(n).padStart(2,'0')).join(':');
        const update = () => {
          if (!player.isConnected && $('preview-content').childElementCount) return;
          const duration = Number.isFinite(player.duration) ? player.duration : 0;
          fill.style.width = (duration ? player.currentTime/duration*100 : 0)+'%';
          seek.value = duration ? Math.round(player.currentTime/duration*1000) : 0;
          seek.disabled = !duration;
          time.textContent = stamp(player.currentTime)+' / '+stamp(duration);
          play.classList.toggle('is-playing',!player.paused);
          play.title = player.paused ? tx('Воспроизвести · Пробел') : tx('Пауза · Пробел');
          seek.setAttribute('aria-valuetext',time.textContent);
        };
        play.onclick = () => player.paused ? player.play().catch(()=>toast(tx('Не удалось воспроизвести видео'))) : player.pause();
        player.onclick = play.onclick;
        seek.oninput = () => {
          if (!Number.isFinite(player.duration)) return;
          player.currentTime = player.duration*Number(seek.value)/1000;
          update();
        };
        for (const name of ['loadedmetadata','durationchange','timeupdate','seeked','play','pause']) player.addEventListener(name,update);
        update();
      }
      $('preview-close').onclick=()=> $('file-preview').close();
      $('file-preview').addEventListener('cancel', event => {
        if (!event.currentTarget.matches('.cinema,:fullscreen')) return;
        event.preventDefault();
        $('media-expand').click();
      });
      $('file-preview').addEventListener('click',event=>{if(event.target===event.currentTarget)event.currentTarget.close();});
      $('file-preview').addEventListener('keydown',event=>{
        if(event.target.closest('textarea'))return;
        const video=$('preview-content').querySelector('video');
        if(video) {
          if(event.code==='Space'){event.preventDefault();event.stopPropagation();$('media-play-btn').click();return;}
          if(event.target.matches('input'))return;
          if(['ArrowLeft','ArrowRight'].includes(event.key) && !event.shiftKey){
            event.preventDefault();
            if(Number.isFinite(video.duration))video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+(event.key==='ArrowLeft'?-5:5)));
            return;
          }
          if(event.code==='KeyM'){$('media-mute').click();return;}
          if(event.code==='KeyF'){$('media-expand').click();return;}
        }
        if(event.code==='Space'){event.preventDefault();event.stopPropagation();$('file-preview').close();return;}
        if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
        const button=$(event.key==='ArrowLeft'?'preview-prev':'preview-next');
        if(!button.hidden){event.preventDefault();button.click();}
      });
      $('file-preview').addEventListener('close',()=>{
        void setVideoFullscreen(false);
        previewVersion++;
        releasePreviewVideo();
        $('preview-content').replaceChildren();
      });

      function beginFileDrag(event,file,wrap) {
        const ids = wrap && selection.has(file.id) ? [...selection].filter(id=>!id.startsWith('folder:')) : [file.id];
        vaultDrag = {id:file.id,ids,wrap,copy:event.ctrlKey};
        wrap?.classList.add('is-vault-drag-source');
        dragBoard(true);
      }
      function startFileDrag(event,file,wrap) {
        event.preventDefault();
        if (vaultDrag) return;
        beginFileDrag(event,file,wrap);
        host.drag({ids:vaultDrag.ids,icon:event.currentTarget.querySelector('img')?.src,copy:event.ctrlKey});
      }
      function trackFile(down,file,wrap) {
        if(down.button!==0 || !down.isPrimary || vaultDrag || folderDrag)return;
        down.stopPropagation();
        const card=down.currentTarget, id=down.pointerId;
        const listeners=new AbortController(), options={signal:listeners.signal,capture:true};
        let ghost,hover,area,latest,frame=0,labelWidth,labelHeight;
        function cleanup(){
          cancelAnimationFrame(frame);
          listeners.abort();
          ghost?.remove();
          hover?.classList.remove('is-vault-drop-folder');
          if(card.hasPointerCapture(id))card.releasePointerCapture(id);
        }
        function finish(e){
          if(e.pointerId!==id)return;
          cleanup();
          if(!ghost)return;
          if(e.type==='pointerup'){
            const suppress=click=>{click.stopImmediatePropagation();click.preventDefault();};
            window.addEventListener('click',suppress,true);
            setTimeout(()=>window.removeEventListener('click',suppress,true),0);
          }
          const hit=document.elementFromPoint(e.clientX,e.clientY);
          const folder=hit?.closest('.inventory-folder,.side-item[data-color-folder]');
          if(e.type==='pointerup' && (folder||board.contains(hit))){
            dropVault({target:hit,clientX:e.clientX,clientY:e.clientY,ctrlKey:e.ctrlKey,preventDefault(){}},
              folder?.dataset.colorFolder,!!folder);
          }
          finishFileDrag();
        }
        function exportFile(e){
          if(!ghost || !vaultDrag)return;
          cleanup();
          dragBoard(false);
          host.drag({ids:vaultDrag.ids,icon:card.querySelector('img')?.src,copy:vaultDrag.copy||e.ctrlKey,fromGrid:true});
        }
        function move(e){
          if(e.pointerId!==id)return;
          if(!ghost){
            if(Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)<5)return;
            card.setPointerCapture(id);
            beginFileDrag(down,file,wrap);
            area=inventoryPane.getBoundingClientRect();
            ghost=document.createElement('div');
            ghost.className='inventory-drag-label';
            ghost.popover='manual';
            ghost.textContent=vaultDrag.ids.length>1 ? tx('Файлов: ')+vaultDrag.ids.length : card.title;
            inventoryPane.append(ghost);
            // Use the viewport even inside a transformed settings panel.
            ghost.showPopover();
            labelWidth=ghost.offsetWidth;
            labelHeight=ghost.offsetHeight;
          }
          // Hand off while the button is still down, before Chromium stops sending moves.
          if(e.clientX<Math.max(8,area.left)||e.clientY<Math.max(8,area.top)||
             e.clientX>=Math.min(innerWidth-8,area.right)||e.clientY>=Math.min(innerHeight-8,area.bottom))return exportFile(e);
          latest=e;
          if(!frame)frame=requestAnimationFrame(paintDrag);
        }
        function paintDrag(){
          frame=0;
          const e=latest;
          const x=e.clientX+labelWidth+8>innerWidth ? e.clientX-labelWidth-8 : e.clientX+8;
          const y=e.clientY+labelHeight+8>innerHeight ? e.clientY-labelHeight-8 : e.clientY+8;
          ghost.style.transform='translate3d('+Math.max(0,x)+'px,'+Math.max(0,y)+'px,0)';
          const hit=document.elementFromPoint(e.clientX,e.clientY);
          const folder=hit?.closest('.inventory-folder,.side-item[data-color-folder]');
          if(hover!==folder){
            hover?.classList.remove('is-vault-drop-folder');
            hover=folder;
          }
          if(hover||!board.contains(hit)){
            hover?.classList.add('is-vault-drop-folder');
            cell.hidden=true;
            restoreSlots();
          }else previewVaultOrder(e);
        }
        window.addEventListener('pointermove',move,options);
        window.addEventListener('pointerup',finish,options);
        window.addEventListener('pointercancel',finish,options);
        card.addEventListener('lostpointercapture',e=>{
          if(e.pointerId===id && ghost && (e.buttons&1))exportFile(e);
          else finish(e);
        },options);
        document.documentElement.addEventListener('pointerleave',e=>{
          if(e.pointerId===id && (e.buttons&1))exportFile(e);
        },{signal:listeners.signal});
        window.addEventListener('keydown',e=>{if(e.key==='Escape')finish({pointerId:id,clientX:-1,clientY:-1});},options);
      }
      function fileTile(c,cc) {
          const wrap=document.createElement('div');wrap.className='v-card-wrap';wrap.dataset.entry=c.id;wrap.dataset.chipId=c.id;
          const link=isLink(c);
          if(link){wrap.dataset.cols='2';wrap.classList.add('inventory-link');}
          const label=link && c.text ? c.text.trim() : c.name;
          wrap.innerHTML=`<article class="desk-item" tabindex="0" draggable="true">${inventoryFileVisual(c)}<div class="item-label">${escape(label)}</div></article>`;
          const card=wrap.firstElementChild;card.title=label;
          card.onclick=event=>{selectInventoryItem(event,wrap);if(event.detail===1)sfx.tone(410,440,.04,.055,'sine');};
          card.ondblclick=()=>run(()=>action('open',{id:c.id,system:true}));
          card.oncontextmenu=e=>itemMenu(e,c.id);
          card.draggable=false;
          card.onpointerdown=e=>trackFile(e,c,wrap);
          card.ondragstart=event=>startFileDrag(event,c,wrap);

          if (!link && (isPhoto(c)||isVideo(c)||['EXE','LNK'].includes(c.ext))) mediaObserver.observe(wrap.querySelector('[data-preview]'));
          return wrap;
      }

      function renderVault(animateOrder = true){
        const grid=$('vault-grid'),before=animateOrder && activeMode==='vault' ? positions(grid,'.v-card-wrap') : null;mediaObserver.disconnect();
        renderInventoryNavigation();
        controls.render(folders,chips,activeFolderId);
        if($('crown-status'))$('crown-status').textContent=`${activeMode==='desktop'?tx('рабочий стол'):tx('чип данных')} · ${chipCount()}`;
        document.dispatchEvent(new CustomEvent('capri:file-count',{detail:chips.length}));
        closeFolderPreview();
        itemsLayer.replaceChildren();
        const current = activeFolderId || folders.find(folder=>folder.id==='main')?.id;
        const subfolders = folders.filter(folder => folder.id !== 'main' &&
          (activeFolderId ? folder.parentId === activeFolderId : !folder.parentId || folder.parentId === current));
        itemsLayer.append(...subfolders.filter(folder=>(!controls.focus || folder.id===controls.focus) && (controls.matches(folder.name)||chips.some(c=>c.folderId===folder.id && controls.matches(c.name)))).map(folderTile));
        const cc=controls.focus ? [] : chips.filter(file=>file.folderId===current && (controls.matches(file.name)||isLink(file)&&controls.matches(file.text||'')));
        for(const c of cc) itemsLayer.append(fileTile(c,cc));
        placeCards();syncSelection();icons(inventoryPane);
        if(before)animatePositions(grid,'.v-card-wrap',before);
      }

      function allowVaultDrop(event) {
        if (!acceptVaultDrop(event)) return false;
        if (vaultDrag) event.dataTransfer.dropEffect='copy';
        return true;
      }

      function previewVaultOrder(event) {
        if (event.dataTransfer && !allowVaultDrop(event)) return;
        const bounds = board.getBoundingClientRect();
        if (event.clientY < bounds.top + 28) board.scrollTop -= 14;
        else if (event.clientY > bounds.bottom - 28) board.scrollTop += 14;
        board.classList.add('is-inventory-dragging');
        const source = folderDrag || vaultDrag?.wrap;
        const span = Math.min(columns,Number(source?.dataset.cols)||1);
        const raw = dropSlot(event);
        const slot = raw-Math.max(0,raw%columns+span-columns);
        const occupied = cards().some(card=>card!==source && Number(card.dataset.slot)===slot);
        if (event.ctrlKey || source?.parentElement!==itemsLayer) restoreSlots();
        else previewSlot(source,slot);
        cell.className = 'inventory-cell grid-cell ' + (occupied?'hover-shift':'hover-empty');
        const height = Number(source?.dataset.rows)||1;
        drawInventoryCells(Math.max(gridLayer.childElementCount-2,slot+(height-1)*columns+span-1));
        cell.style.gridArea = (Math.floor(slot/columns)+1)+' / '+(slot%columns+1)+' / span '+height+' / span '+span;
        cell.hidden = false;
      }

      function dropVault(event, tabId = activeFolderId || controls.focus, onFolder = !!controls.focus) {
        event.preventDefault();
        const drag = vaultDrag;
        if (drag) {
          const copy = drag.copy || event.ctrlKey;
          const destination = tabId || folders.find(folder=>folder.id==='main')?.id || folders[0]?.id;
          if (!destination) return;
          const args = {id:drag.id,ids:drag.ids,tabId:destination};
          const differentFolder = chips.some(chip=>drag.ids.includes(chip.id) && chip.folderId!==destination);
          if (copy || differentFolder) {
            const target = dropSlot(event);
            drag.commit = async () => {
              await action(copy?'copyToTab':'moveToTab',args);
              if (!copy && !onFolder) {
                saveSlot(cards().find(card=>card.dataset.chipId===drag.id),target,drag.ids);
              }
            };
          } else if (onFolder) {
            const body = event.target.closest('.vw-files');
            const over = event.target.closest('[data-chip-id]');
            if (body && !drag.ids.includes(over?.dataset.chipId)) {
              drag.commit = () => {
                const group = [...body.children].filter(card=>drag.ids.includes(card.dataset.chipId));
                const ordered = [...body.children].filter(card=>!group.includes(card));
                ordered.splice(over ? ordered.indexOf(over) : ordered.length,0,...group);
                ordered.forEach((card,i)=>slots.set(JSON.stringify([destination,card.dataset.entry]),i));
                try { localStorage.setItem('capri.inventory.slots',JSON.stringify(Object.fromEntries(slots))); } catch {}
                renderVault();
              };
            }
          }
          else {
            const slot = dropSlot(event);
            drag.commit = () => saveSlot(drag.wrap,slot,drag.ids);
          }
          dragBoard(false);
          return;
        }
        dragBoard(false);
        run(async()=>{
          const saved=await storeDrop({backpackAdd:host.add,pathForFile:host.pathForFile},event,tabId||'main');
          if(saved.some(item=>item.kind==='link'))toast(tx('Ссылка записана'));
          await refresh();
        });
      }
      $('vault-grid').ondragover=previewVaultOrder;
      $('vault-grid').ondrop=event=>dropVault(event);
      board.ondragleave = event => { if (!board.contains(event.relatedTarget) && !vaultDrag && !folderDrag) dragBoard(false); };
      let marquee = null, suppressBoardClick = false;
      const selectionBox = document.createElement('div');
      selectionBox.className='inventory-selection-box';
      selectionBox.hidden=true;
      board.append(selectionBox);
      board.addEventListener('pointerdown',event=>{
        if(event.button!==0 || event.target.closest('.desk-item,.vw-head,.vw-grip,button,input,textarea') || vaultDrag || folderDrag)return;
        const rect=board.getBoundingClientRect();
        marquee={scope:event.target.closest('.vw-files'),id:event.pointerId,x:event.clientX-rect.left+board.scrollLeft,y:event.clientY-rect.top+board.scrollTop,
          original:new Set(selection),add:event.ctrlKey||event.metaKey||event.shiftKey,toggle:event.ctrlKey||event.metaKey,active:false};
        board.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      board.addEventListener('pointermove',event=>{
        if(!marquee || event.pointerId!==marquee.id)return;
        const rect=board.getBoundingClientRect();
        const x=event.clientX-rect.left+board.scrollLeft, y=event.clientY-rect.top+board.scrollTop;
        if(!marquee.active && Math.hypot(x-marquee.x,y-marquee.y)<4)return;
        marquee.active=true;
        const left=Math.min(x,marquee.x),top=Math.min(y,marquee.y);
        const right=Math.max(x,marquee.x),bottom=Math.max(y,marquee.y);
        Object.assign(selectionBox.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
        selectionBox.hidden=false;
        selection.clear();
        if(marquee.add)for(const id of marquee.original)selection.add(id);
        const scope=marquee.scope;
        const clip=(scope||board).getBoundingClientRect();
        for(const card of scope?scope.children:cards()){
          const item=card.firstElementChild.getBoundingClientRect();
          if(item.bottom<=clip.top||item.top>=clip.bottom||item.right<=clip.left||item.left>=clip.right)continue;
          const itemLeft=item.left-rect.left+board.scrollLeft, itemTop=item.top-rect.top+board.scrollTop;
          if(itemLeft>=right || itemLeft+item.width<=left || itemTop>=bottom || itemTop+item.height<=top)continue;
          const id=card.dataset.entry;
          if(marquee.toggle && marquee.original.has(id))selection.delete(id);
          else selection.add(id);
        }
        syncSelection();
        if(event.clientY<clip.top+24)(scope||board).scrollTop-=12;
        else if(event.clientY>clip.bottom-24)(scope||board).scrollTop+=12;
      });
      function endMarquee(event) {
        if(!marquee || event.pointerId!==marquee.id)return;
        if(event.type==='pointercancel'){
          selection.clear();
          for(const id of marquee.original)selection.add(id);
          syncSelection();
        }
        suppressBoardClick=marquee.active;
        marquee=null;
        selectionBox.hidden=true;
        if(board.hasPointerCapture(event.pointerId))board.releasePointerCapture(event.pointerId);
        setTimeout(()=>{suppressBoardClick=false;},0);
      }
      board.addEventListener('pointerup',endMarquee);
      board.addEventListener('pointercancel',endMarquee);
      board.onclick=event=>{
        if(suppressBoardClick || event.target.closest('.desk-item,.vw-head,.vw-grip') || event.ctrlKey || event.metaKey || event.shiftKey)return;
        selection.clear();syncSelection();
      };
      document.addEventListener('click',event=>{
        if (!event.target.closest?.('#file-menu')) hideVaultMenu($('file-menu'));
      });
      document.addEventListener('keydown',e=>{
        if(activeMode!=='vault'||e.target.closest?.('input,textarea,dialog'))return;
        if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();if(historyIndex>0)navigate(history[--historyIndex],false,-1);return;}
        const id=[...selection].find(id=>!id.startsWith('folder:')) || [...selection][0],mod=e.ctrlKey||e.metaKey;
        if(mod&&e.code==='KeyV'){e.preventDefault();run(()=>action('capture',{tabId:activeFolderId||controls.focus||'main',move:true}));}
        else if(mod&&e.code==='KeyA'){e.preventDefault();const scope=[...itemsLayer.querySelectorAll('[data-chip-id]')].find(el=>el.dataset.chipId===anchor)?.closest('.vw-files');
          selection.clear();for(const card of scope?scope.children:cards())selection.add(card.dataset.entry);syncSelection();}
        else if(mod&&e.code==='KeyZ'&&undoId){e.preventDefault();run(()=>action('undoDrag',{undoId}));}
        else if(id?.startsWith('folder:') && (e.key==='Enter'||e.code==='Space')){
          e.preventDefault();e.stopPropagation();
          const folder=getFolder(id.slice(7));
          if(e.key==='Enter')navigate(folder.id);
          else showFolderPreview(folder,cards().find(card=>card.dataset.entry===id).firstElementChild);
        }
        else if(id && !id.startsWith('folder:')){if(mod&&['KeyC','KeyX'].includes(e.code)){e.preventDefault();run(()=>selectedAction(e.code==='KeyC'?'copy':'cut',id));}else if(e.key==='Delete')run(()=>selectedAction('delete',id));else if(e.key==='F2'){e.preventDefault();run(()=>editItem(id));}else if(e.code==='Space'){e.preventDefault();if(!e.repeat){run(()=>preview(id));sfx.tone(430,430,.055,.1,'sine');}}else if(e.key==='Enter')run(()=>action('open',{id}));else if(e.key.startsWith('Arrow')){e.preventDefault();const els=[...document.querySelectorAll('[data-chip-id]')],cols=columns;let at=els.findIndex(el=>el.dataset.chipId===anchor);const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[e.key];at=Math.max(0,Math.min(els.length-1,at+step));if(!e.shiftKey)selection.clear();anchor=els[at]?.dataset.chipId;if(anchor)selection.add(anchor);syncSelection();els[at]?.firstElementChild.focus();}}
      });
      function finishFileDrag(effect){
        const drag = vaultDrag;
        vaultDrag = null;
        drag?.wrap?.classList.remove('is-vault-drag-source');
        dragBoard(false);
        run(()=>effect !== 'Error' && drag?.commit ? drag.commit() : refresh());
      }
      host.onDragDone(finishFileDrag);
      host.onUndoReady(payload=>{undoId=payload.undoId;toast(tx('Файлы перемещены · Ctrl+Z — отменить'));});

      // ---------- Переключение вкладок ----------
      function switchMode(mode,fromSettings=false) {
        if(fromSettings && activeMode===mode)return;
        if(embedded && !fromSettings){document.dispatchEvent(new CustomEvent('capri:navigate',{detail:mode==='vault'?'vault':'main'}));return;}
        activeMode = mode;
        document.querySelectorAll('.top-tab').forEach((t) => t.classList.toggle('is-active', t.dataset.mode === mode));
        $('pane-desktop').hidden = mode !== 'desktop';
        $('pane-vault').hidden = mode !== 'vault';
        hideVaultMenu($('file-menu'));
        sfx.click();
        if (mode === 'vault') {
          // refresh() already rebuilds changed files. Keep decoded thumbnails on tab switches.
          placeCards();
          syncSelection();
          if ($('crown-status')) $('crown-status').textContent = tx('чип данных · ') + chipCount();
        }
        else {
          closeFolderPreview();
          if ($('crown-status')) $('crown-status').textContent = tx('рабочий стол · ') + chipCount();
        }
        if (mode === 'desktop') { requestFit(); run(syncTimers); }
      }

      document.querySelectorAll('.top-tab').forEach((t) => t.addEventListener('click', () => switchMode(t.dataset.mode)));

      window.capriDesktop={get fileCount(){return chips.length;},setMode:mode=>switchMode(mode,true)};
      // ---------- Кнопки справа сверху в Хранилище (Фото 2) ----------
      async function importPaths(directory) {
        const paths=await (directory ? host.pickFolder() : host.pickFiles());
        if(!paths?.length)return;
        const result=await host.add({files:paths,tabId:activeFolderId || controls.focus || 'main',foldersAsTabs:directory,move:true});
        if(result?.ok===false)throw Error(result.error);
        await refresh();renderWidgets();
      }
      // ---------- ПКМ на рабочем столе: добавление виджетов + настройки трея ----------
      function addWidget(type, title, span, green) {
        widgets.push({ id: 'w-' + Date.now(), type, title, span, green });
        sfx.chime();
        if(embedded)renderWidgets();
        switchMode('desktop');
        toast(`Добавлен виджет: ${title}`);
      }

      function windowFrameMenu(e){
        const shell=$('capri-shell');
        menu(e,[
          [shell.classList.contains('is-pinned')?tx('Снять закрепление окна'):tx('Закрепить окно'),'pin',async()=>{
            const result=await controlWindow('pin-top');
            if(!result?.ok)return;
            shell.classList.toggle('is-pinned',result.pinned);
            playPinSound(result.pinned);
          }],
          ...(floating?[[tx('Закрыть виджет'),'x',()=>controlWindow('close')]]:[])
        ]);
      }
      $('capri-shell').addEventListener('contextmenu',e=>{
        if(e.target===$('capri-shell') || e.target.closest('.bar-top,.topbar,.hud,.win-frame-violet,.win-frame-pink')){
          if(!e.target.closest('button,input,textarea'))windowFrameMenu(e);
        }
      });
      $('capri-window').addEventListener('contextmenu', (e) => {
        if(e.defaultPrevented || e.target.closest?.('.note-card,.note-item,.sidebar-item'))return;
        if(floating&&!desktopFolder&&e.target.closest('#widgets-grid')){
          windowFrameMenu(e);
          return;
        }
        if(embedded && !e.target.closest?.('.embedded-workspace'))return;
        if(e.target.closest?.('#pane-vault')){
          if(e.target.closest?.('.desk-item,input,textarea'))return;
          const selectedFiles=chips.filter(file=>selection.has(file.id)).map(file=>file.id);
          menu(e,[
            [tx('Вставить'),'clipboard',()=>action('capture',{tabId:activeFolderId||controls.focus||'main',move:true})],
            [tx('Создать папку'),'folder-plus',()=>document.getElementById('create-folder').click()],
            [tx('Подключить папку'),'external-link',()=>document.getElementById('add-shortcut').click()],
            [tx('Перенести файлы с диска…'),'file-input',()=>importPaths(false)],
            [tx('Перенести папку с диска…'),'folder-input',()=>importPaths(true)],
            [tx('Переместить на диск…'),'folder-output',()=>action('moveToDirectory',{id:selectedFiles[0],ids:selectedFiles}),!selectedFiles.length],
            [tx('Показать в Проводнике'),'folder-open',()=>action('folder',{tabId:activeFolderId,all:!activeFolderId})],
          ]);return;
        }
        // Desktop widgets are managed by the explicit pin menu.
      });
      function showWidgetMenu(){
        const ctx=$('capri-ctx'),button=$('widget-menu-button');ctx.replaceChildren();
        ctx.innerHTML=`<header>${tx('Виджеты рабочего стола')}<button type="button" aria-label="${tx('Закрыть')}">ESC</button></header>
          <input type="search" placeholder="${tx('Поиск виджетов')}" aria-label="${tx('Поиск виджетов')}" autocomplete="off">
          <div class="widget-options"></div>`;
        const search=ctx.querySelector('input'),options=ctx.querySelector('.widget-options');
        ctx.querySelector('header button').onclick=()=>{button.click();button.focus();};
        search.oninput=()=>{
          const query=search.value.trim().toLowerCase();
          for(const row of options.children)row.hidden=!row.textContent.toLowerCase().includes(query);
        };
        for(const definition of DEFAULT_WIDGETS){
          const row=document.createElement('div');row.className='widget-menu-row';options.append(row);
          const label=document.createElement('label');label.className='widget-pin-row';
          const input=document.createElement('input');input.type='checkbox';input.dataset.pinWidget=definition.type;input.checked=widgets.some(w=>w.type===definition.type);
          const text=document.createElement('span');text.textContent=tx(definition.title);label.append(input,text);row.append(label);
          input.onchange=()=>{if(input.checked)widgets.push({...definition,id:'w-'+definition.type+'-'+Date.now()});else widgets=widgets.filter(w=>w.type!==definition.type);renderWidgets();};
          if(embedded){
            const pin=document.createElement('button');pin.type='button';pin.className='ctx-btn widget-menu-detach';pin.textContent='↗';pin.title=tx('На рабочий стол');pin.setAttribute('aria-label',`${pin.title} · ${tx(definition.title)}`);
            pin.onclick=async event=>{
              event.preventDefault();
              const widget=widgets.find(w=>w.type===definition.type);
              const card=widget&&$('widgets-grid').querySelector(`[data-wid="${widget.id}"]`);
              const bounds=card?.getBoundingClientRect();
              const x=bounds?window.screenX+bounds.left:event.screenX-100;
              const y=bounds?window.screenY+bounds.top:event.screenY-16;
              const size=widgetLimits[definition.type];
              if(await host.detach(definition.type,{x,y,width:bounds?.width||size.width,height:bounds?.height||size.height}))playPinSound(true);
            };
            row.append(pin);
          }
        }
        const reset=document.createElement('button');reset.className='ctx-btn';reset.dataset.widgetReset='';reset.textContent=tx('Сбросить порядок и размеры');reset.onclick=()=>{responsiveLayout=new Map();widgets=DEFAULT_WIDGETS.map(w=>({...w}));renderWidgets();ctx.hidden=true;button.setAttribute('aria-expanded','false');};ctx.append(reset);
        ctx.hidden=false;
        const r=button.getBoundingClientRect(),width=ctx.offsetWidth,height=ctx.offsetHeight;
        ctx.style.left=Math.max(8,Math.min(innerWidth-width-8,r.right-width))+'px';
        ctx.style.top=Math.max(8,Math.min(innerHeight-height-8,r.bottom+6))+'px';
        button.setAttribute('aria-expanded','true');
        search.focus({preventScroll:true});
      }
      $('widget-menu-button').onclick=e=>{e.stopPropagation();if(!$('capri-ctx').hidden){$('capri-ctx').hidden=true;e.currentTarget.setAttribute('aria-expanded','false');}else showWidgetMenu();};

      document.addEventListener('click', (e) => {
        if (!e.target.closest?.('#capri-ctx,#widget-menu-button')) {$('capri-ctx').hidden=true;$('widget-menu-button').setAttribute('aria-expanded','false');}

      });

      // Закреп и сворачивание
      $('btn-pin')?.addEventListener('click', () => run(async()=>{
        const result=await controlWindow('pin-top');
        if(!result?.ok&&floating)return;
        $('capri-shell').classList.toggle('is-pinned',result.pinned);
        $('btn-pin')?.classList.toggle('is-pinned',result.pinned);
        if(floating)playPinSound(result.pinned);
      }));
      $('btn-close')?.addEventListener('click', () => floating?controlWindow('close'):host.close());


      document.addEventListener('keydown',event=>{
        if (event.key !== 'Escape') return;
        const dialog = activeMode === 'vault' && $('file-preview').open ? $('file-preview') : $('text-dialog').open ? $('text-dialog') : null;
        const menuOpen = activeMode === 'vault' && (folderPreview.matches(':popover-open') || vaultMenus.some(id=>!$(id).hidden));
        if (!dialog && !menuOpen && $('capri-ctx').hidden) return;
        event.preventDefault();
        if (dialog) { dialog.close(''); return; }
        if(!$('capri-ctx').hidden){
          $('capri-ctx').hidden=true;
          $('widget-menu-button').setAttribute('aria-expanded','false');
          $('widget-menu-button').focus();
        }
        closeFolderPreview();
        vaultMenus.forEach(id=>hideVaultMenu($(id)));
      },true);
      host.onChanged(()=>run(refresh));host.onError(toast);
      async function updateDisk(){
        if(document.hidden)return;
        disk=await host.diskUsage();
        renderDiskUsage();
        if(system)renderSystem();
      }
      run(refresh);
      run(updateDisk);setInterval(()=>run(updateDisk),30000);
      async function updateSystem(){
        if(document.hidden || activeMode!=='desktop' || !$('pane-desktop').querySelector('[data-system]'))return;
        system=await host.systemUsage();
        renderSystem();
      }
      run(updateSystem);setInterval(()=>run(updateSystem),2000);
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden)return;
        if(activeMode==='desktop')run(syncTimers);
        run(updateDisk);
        run(updateSystem);
      });
      run(async()=>{const result=await controlWindow('pin-state');$('capri-shell').classList.toggle('is-pinned',result.pinned);$('btn-pin')?.classList.toggle('is-pinned',result.pinned);});
      localizeWorkspaceMarkup(document);
      if (embedded) {
        let workspaceLanguage = document.documentElement.lang;
        new MutationObserver(() => {
          if (workspaceLanguage === document.documentElement.lang) return;
          workspaceLanguage = document.documentElement.lang;
          localizeWorkspaceMarkup(document);
          renderWidgets();
          renderVault(false);
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      }
      const notes=createNotesController(host,{toast});
      run(async()=>{await notes.init(noteText);noteText='';save();});
      icons();
      renderWidgets();
      renderVault();
      if(desktopFolder)switchMode('vault');
      if (floating && host.onWidgetVisibility) {
        host.onWidgetVisibility(setWindowVisibility);
      } else if (!embedded && host.onVisibility) {
        document.body.classList.add('standalone-desktop');
        shell.classList.add('cp-pre');
        host.onVisibility(setWindowVisibility);
      } else if (!embedded) revealWhenVisible($('capri-shell'));

      setTimeout(() => $('capri-window').classList.remove('is-booting'), 400);
    })();
  
