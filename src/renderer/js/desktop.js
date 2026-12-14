import { mountInventoryView } from './inventory-view.mjs';
import { fixTextLocally } from './textfix-local.mjs';
import {mountTasksWidget} from './tasks-widget.mjs';
import {fitWidgetLayout} from './widget-layout.mjs';
import {dockOffset,touchingWidgets} from './widget-docking.mjs';
import {createNotesController} from './notes-widget.mjs';
import {renderTimerDials} from './timer-dials.mjs';
import {playPinSound,windowArrival} from './window-effects.mjs';

    (function () {
      'use strict';

      const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      const host = window.chip;
      const embedded=!!window.mf;
      const floating=!embedded&&new URLSearchParams(location.search).get('widget');
      const controlWindow=action=>floating?host.widgetControl(action):host.windowControl(action);
      if(floating){
        document.body.classList.add('floating-widget');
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
        for(const {el,a,b} of frames)if(!el.classList.contains('widget-drag-source') && a && (a.x!==b.x||a.y!==b.y))el.animate([{transform:`translate(${a.x-b.x}px,${a.y-b.y}px)`},{transform:'none'}],{duration,easing:'cubic-bezier(.2,.8,.2,1)'});
      }

      let system = null;
      const gb=b=>(b/1073741824).toLocaleString('ru',{maximumFractionDigits:1})+' ГБ';
      function renderSystem(){if(embedded && activeMode!=='desktop')return;document.querySelectorAll('[data-system]').forEach(el=>{el.innerHTML=system ? `<div class="resource"><span>ЦП</span><strong>${system.cpuPercent ?? '—'}%</strong><meter min="0" max="100" value="${system.cpuPercent || 0}"></meter></div><div class="resource"><span>Оперативная память</span><strong>${gb(system.memoryUsed)} / ${gb(system.memoryTotal)}</strong><meter min="0" max="${system.memoryTotal}" value="${system.memoryUsed}"></meter></div><div class="resource"><span>Диск хранилища</span><strong>${diskPercent()} · ${disk ? gb(disk.used)+' / '+gb(disk.total) : '—'}</strong><meter min="0" max="${disk?.total || 1}" value="${disk?.used || 0}"></meter></div><small>Время работы: ${Math.floor(system.uptime/3600)} ч ${Math.floor(system.uptime%3600/60)} мин</small>` : 'Получаю данные системы…';});}

      const diskPercent = () => disk?.total ? Math.round(disk.used / disk.total * 100) + '%' : '—';
      const diskFree = () => disk ? (disk.free / 1073741824).toLocaleString('ru', {maximumFractionDigits:1}) + ' ГБ свободно' : 'Диск недоступен';
      async function run(task) {try {return await task();} catch(e) {toast(e.message || String(e));}}
      async function action(name, input) {
        const result = await host.action(name, input);
        if(result?.ok === false) throw Error(result.error || 'Операция не выполнена');
        await refresh(); return result;
      }
      async function refresh() {
        const data = await host.state();
        const snapshot=JSON.stringify([data.tabs,data.items]);
        const changed=snapshot!==vaultSnapshot;vaultSnapshot=snapshot;
        folders = data.tabs;
        chips = data.items.map(c => ({...c, folderId:c.tabId, ext:(c.name.includes('.')?c.name.split('.').pop():{text:'TXT',link:'URL',media:'MEDIA'}[c.kind] || 'FILE').toUpperCase().slice(0,8)}));
        if(activeFolderId && !folders.some(f => f.id === activeFolderId)) activeFolderId=null;
        if(changed)renderVault();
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
      let soundOn = true;
      let voiceOn = true;

      const sfx = {
        ctx: null, comp: null,
        ac() {
          if (!soundOn) return null;
          if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            try {
              this.ctx = new AC();
              this.comp = this.ctx.createDynamicsCompressor();
              const g = this.ctx.createGain();
              g.gain.value = 0.28;
              this.comp.connect(g).connect(this.ctx.destination);
            } catch (e) { return null; }
          }
          if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          return this.ctx;
        },
        tone(f0, f1, dur, vol, type, at) {
          const ctx = this.ac();
          if (!ctx) return;
          const t = ctx.currentTime + (at || 0);
          const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
          lp.type = 'lowpass'; lp.frequency.value = 2400;
          o.type = type || 'sine';
          o.frequency.setValueAtTime(f0, t);
          if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(vol || 0.03, t + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(lp).connect(g).connect(this.comp);
          o.start(t); o.stop(t + dur + 0.02);
        },
        click() { this.tone(540, 810, 0.05, 0.028, 'triangle', 0); },
        chime() { this.tone(660, 990, 0.12, 0.035, 'sine', 0); this.tone(990, 1320, 0.16, 0.03, 'triangle', 0.07); }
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
      let responsiveLayout=new Map(),layoutWidth=0;
      let layoutScroll={normal:{x:0,y:0},expanded:{x:0,y:0}};
      let tasks = [
        { id: 't1', text: 'Навести порядок на рабочем столе Капри', done: true },
        { id: 't2', text: 'Перетащить виджеты под себя', done: false }
      ];
      let saved;
      try {saved=JSON.parse(localStorage.getItem('capri.desktop.v1') || 'null');} catch {}
      if(saved) {
        if(Array.isArray(saved.widgets)) widgets=saved.widgets.filter(w=>DEFAULT_WIDGETS.some(d=>d.type===w.type));
        for(const w of widgets)if(w.layouts?.normal && Number.isFinite(w.layouts.normal.x) && Number.isFinite(w.layouts.normal.y)){w.x=w.layouts.normal.x;w.y=w.layouts.normal.y;}
        if(saved.layoutScroll && typeof saved.layoutScroll==='object')layoutScroll={...layoutScroll,...saved.layoutScroll};
        timers=Array.isArray(saved.timers)?saved.timers:[];
        noteText=typeof saved.noteText==='string'?saved.noteText:'';
        tasks=Array.isArray(saved.tasks)?saved.tasks:tasks;
        soundOn=saved.soundOn!==false;voiceOn=saved.voiceOn!==false;
      }
      if(floating){
        widgets=DEFAULT_WIDGETS.filter(w=>w.type===floating).map(w=>({...w,x:0,y:0}));
        timers=[];noteText='';
      }
      let floatingExpanded=false;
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
        const savedWidgets=widgets.map(preferredWidget);for(const w of savedWidgets)if(Number.isFinite(w.x)&&Number.isFinite(w.y)){w.layouts ||= {};w.layouts[layoutMode]={x:w.x,y:w.y};}localStorage.setItem('capri.desktop.v1',JSON.stringify({widgets:savedWidgets,timers,noteText,tasks,soundOn,voiceOn,layoutScroll}));} catch {}}
      window.addEventListener('beforeunload',()=>{const pane=$('pane-desktop');if(pane)layoutScroll[layoutMode]={x:pane.scrollLeft,y:pane.scrollTop};save();});
      let dragWidgetId = null,pendingWidgetRender=false;
      document.addEventListener('notes:collapsed',()=>{if(pendingWidgetRender){pendingWidgetRender=false;renderWidgets();}});
      function switchWidgetLayout(expanded){
        const next=expanded?'expanded':'normal';if(next===layoutMode)return;
        const pane=$('pane-desktop'),grid=$('widgets-grid');
        if(dragWidgetId){document.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true}));}
        layoutScroll[layoutMode]={x:pane.scrollLeft,y:pane.scrollTop};
        for(const w of widgets){const preferred=preferredWidget(w);w.layouts ||= {};if(Number.isFinite(preferred.x)&&Number.isFinite(preferred.y))w.layouts[layoutMode]={x:preferred.x,y:preferred.y};const target=w.layouts[next] || w.layouts[layoutMode];Object.assign(w,preferred);if(target){w.x=target.x;w.y=target.y;}}
        layoutMode=next;widgetExpansion=null;commitWidgetLayout();fitDesktop(grid);reflowExpandedWidgets(grid);save();
        requestAnimationFrame(()=>{const target=layoutScroll[next]||{x:0,y:0};pane.scrollTo({left:target.x||0,top:target.y||0,behavior:'instant'});});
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
      function reflowExpandedWidgets(grid){for(const root of grid.querySelectorAll('.imported-notes-expanded')){const card=root.closest('.w-card');card.dispatchEvent(new Event('notes:viewport'));root.dispatchEvent(new CustomEvent('notes:resize',{bubbles:true,detail:{expanded:true,minimized:false}}));}}
      function fitDesktop(grid){
        const width=$('pane-desktop').clientWidth-6;if(width<=0){layoutWidth=0;applyWidgetPositions(grid);return;}
        const fitted=fitWidgetLayout(widgets.map(w=>({...w,...responsiveLayout.get(w.id)})),width,widgetGap);
        for(const w of widgets){Object.assign(w,fitted.get(w.id));const el=grid.querySelector(`[data-wid="${w.id}"]`);if(el){el.style.width=w.width+'px';el.style.height=w.height+'px';}}
        layoutWidth=width;applyWidgetPositions(grid);
      }
      /* Layout changes only positions and available width; card DOM stays intact. */
      let fitFrame=0;
      const requestFit=()=>{if(floating||fitFrame)return;fitFrame=requestAnimationFrame(()=>{fitFrame=0;if(floating||activeMode!=='desktop'||dragWidgetId||widgetExpansion||document.body.classList.contains('resizing-widget')||document.body.classList.contains('workspace-transitioning'))return;const grid=$('widgets-grid');if(!grid?.children.length)return;const width=$('pane-desktop').clientWidth-6;if(width>0&&width!==layoutWidth)fitDesktop(grid);});};
      new ResizeObserver(requestFit).observe($('pane-desktop'));
      document.addEventListener('capri:workspace-transition-end',requestFit);
      document.addEventListener('capri:workspace-transition-end',()=>{if(pendingWidgetRender&&!widgetExpansion){pendingWidgetRender=false;renderWidgets();}requestFit();});
      function applyWidgetPositions(grid){for(const el of grid.querySelectorAll(':scope>.w-card')){const w=widgets.find(w=>w.id===el.dataset.wid);if(!w)continue;el.style.left=w.x+'px';el.style.top=w.y+'px';}grid.style.height=Math.max(180,...widgets.map(w=>w.y+w.height))+24+'px';grid.style.minWidth='0px';}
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
          const wasDocked=touchingWidgets(w,widgets,item=>item).length>1;
          function reorder(){
            const base=grid.getBoundingClientRect(),origin=initialPositions.get(w.id),width=$('pane-desktop').clientWidth-6;
            const group=[w];
            const left=Math.min(...group.map(item=>initialPositions.get(item.id).x));
            const top=Math.min(...group.map(item=>initialPositions.get(item.id).y));
            const right=Math.max(...group.map(item=>initialPositions.get(item.id).x+item.width));
            let dx=Math.max(-left,Math.min(width-right,Math.round((startRect.left-base.left+px-startX)/8)*8-origin.x));
            let dy=Math.max(-top,Math.round((startRect.top-base.top+py-startY)/8)*8-origin.y);
            if(!e.altKey&&!wasDocked){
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
          function tick(){
            if(!active)return;
            ghost.style.transform=`translate(${px-startX}px,${py-startY}px)`;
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
            if(px!==m.clientX || py!==m.clientY)dirty=true;px=m.clientX;py=m.clientY;if(!active && Math.hypot(px-startX,py-startY)<6)return;
            if(!active){active=true;dragWidgetId=w.id;applyWidgetPositions(grid);card.classList.add('widget-drag-source');ghost=cloneWidgetPreview(card);ghost.classList.remove('widget-drag-source');ghost.classList.add('widget-drag-ghost','embedded-workspace');ghost.removeAttribute('id');ghost.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));ghost.style.opacity='.85';ghost.style.left=startRect.left+'px';ghost.style.top=startRect.top+'px';ghost.style.width=startRect.width+'px';ghost.style.height=startRect.height+'px';document.body.append(ghost);document.body.classList.add('dragging-widget');raf=setInterval(tick,25);}
            tick();m.preventDefault();
          };
          const end=m=>{
            if(active&&m.type==='pointerup'){px=m.clientX;py=m.clientY;reorder();}
            clearInterval(raf);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',end,true);document.removeEventListener('pointercancel',end,true);
            if(active){ghost.remove();card.classList.remove('widget-drag-source');document.body.classList.remove('dragging-widget');const outside=embedded&&m.type==='pointerup'&&(m.clientX<0||m.clientY<0||m.clientX>=innerWidth||m.clientY>=innerHeight);
            if(outside)host.detach(w.type,{x:m.screenX-(startX-startRect.left),y:m.screenY-(startY-startRect.top),width:startRect.width,height:startRect.height}).catch(error=>toast(error.message));
            if(outside||m.type==='pointercancel'){for(const w of widgets)Object.assign(w,initialPositions.get(w.id));applyWidgetPositions(grid);}else{widgets.sort((a,b)=>a.y-b.y||a.x-b.x);widgets.forEach(w=>grid.append(grid.querySelector(`[data-wid="${w.id}"]`)));commitWidgetLayout();save();}}
            active=false;dragWidgetId=null;applyWidgetPositions(grid);if(pendingWidgetRender){pendingWidgetRender=false;renderWidgets();}try{head.releasePointerCapture(e.pointerId);}catch{}
          };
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
              <input type="text" class="capri-input" data-role="timer-note" placeholder="Что напомнить? Например: проверить сборку…">
              <div class="timer-row">
                <button type="button" class="preset-chip" data-sec="60">1:00</button>
                <button type="button" class="preset-chip is-active" data-sec="300">5:00</button>
                <button type="button" class="preset-chip" data-sec="600">10:00</button>
                <button type="button" class="btn-slanted-green" data-role="launch">ЗАПУСТИТЬ →</button>
              </div>
            `;
          } else if (w.type === 'queue') {
            const listHtml = timers.length
              ? timers.map((t) => {
                  const h = Math.floor(t.rem / 3600), m = Math.floor((t.rem % 3600) / 60), s = t.rem % 60;
                  return `<div class="queue-item"><span>${escape(t.label)}</span><span class="queue-item__time" data-timer="${t.id}">${pad(h)}:${pad(m)}:${pad(s)}</span><button class="item-delete" data-delete-timer="${t.id}" title="Удалить таймер"><i data-lucide="trash-2"></i></button></div>`;
                }).join('')
              : '<div>Активных таймеров нет.</div>';
            bodyHtml = `<div class="queue-list">${listHtml}</div>`;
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
                <span class="w-tag${w.green ? ' is-green' : ''}">${escape(w.title)}</span>
              </div>
              <div class="w-head__acts">
                ${w.type === 'tasks' ? '<button type="button" class="w-act-link" data-wa="add-task">+ Задача</button>' : ''}
                <button type="button" class="w-act-link w-act-del" data-wa="remove" title="Убрать виджет">×</button>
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
            let restore=null,finishTimer=0;
            card.addEventListener('notes:viewport',()=>{clearTimeout(finishTimer);restore=null;});
            card.addEventListener('notes:resize',e=>{
              const {expanded,minimized}=e.detail;
              if(floating){
                floatingExpanded=expanded;
                void host.widgetExpand(expanded).then(()=>requestAnimationFrame(()=>{
                  if(!floatingExpanded&&pendingWidgetRender){pendingWidgetRender=false;renderWidgets();}
                }));
                return;
              }
              clearTimeout(finishTimer);
              const before=positions(grid,'.w-card'),oldWidth=card.offsetWidth,oldHeight=card.offsetHeight;
              if(!restore)restore=new Map(widgets.map(item=>[item.id,JSON.parse(JSON.stringify(item))]));
              widgetExpansion=restore;
              if(expanded){
                const original=restore.get(w.id),available=$('pane-desktop').clientWidth-6;
                w.width=Math.max(original.width,Math.min(w.type==='tasks'?880:920,available));w.height=w.type==='tasks'?565:560;
                w.x=Math.max(0,Math.min(original.x,available-w.width));
                w.y=original.y;
                resolveWidgetCollisions(w,grid,restore);
              }else{
                for(const item of widgets){const original=restore.get(item.id);if(original)Object.assign(item,JSON.parse(JSON.stringify(original)));}
                if(minimized){w.height=46;resolveWidgetCollisions(w,grid,restore);}else applyWidgetPositions(grid);
              }
              card.style.maxWidth='none';card.style.maxHeight='none';card.style.minHeight=minimized?'46px':widgetLimits[w.type].minH+'px';
              card.style.width=w.width+'px';card.style.height=w.height+'px';
              animatePositions(grid,'.w-card',before,460);
              card.getAnimations().find(animation => animation.id === 'widget-size')?.cancel();
              const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
              if (!reducedMotion && oldWidth && oldHeight) {
                const animation = card.animate([
                  {scale: `${oldWidth / w.width} ${oldHeight / w.height}`, transformOrigin: 'top left'},
                  {scale: '1 1', transformOrigin: 'top left'},
                ], {duration:460,easing:'cubic-bezier(.16,1,.3,1)'});
                animation.id = 'widget-size';
              }
              finishTimer=setTimeout(()=>{if(!expanded&&!minimized){widgetExpansion=null;restore=null;sizeWidget(w,card);save();document.dispatchEvent(new Event('notes:collapsed'));}},reducedMotion ? 0 : 470);
            });
            if(w.type==='note')notes.mount(card.querySelector('[data-notes-widget]'));
            else mountTasksWidget(card.querySelector('[data-tasks-widget]'),{getTasks:()=>tasks,saveTasks:items=>{tasks=items;save();}});
          }
          if(w.type==='timer'){
            renderTimerDials(card.querySelector('.timer-dials-widget'),timerForm,()=>{});
            const input=card.querySelector('[data-role="timer-note"]');
            input.value=timerDraft;
            input.addEventListener('input',()=>{timerDraft=input.value;});
          }
          card.querySelectorAll('[data-home]').forEach(b=>b.onclick=()=>{if(b.dataset.home==='quick')document.getElementById('workspace-quick-settings')?.showModal();else if(b.dataset.home==='chat')document.dispatchEvent(new CustomEvent('capri:navigate',{detail:'chat'}));else document.getElementById('home-quick-'+b.dataset.home)?.click();});
          card.querySelectorAll('[data-delete-timer]').forEach(b=>b.onclick=e=>{e.stopPropagation();run(async()=>{await host.timer('remove',{id:b.dataset.deleteTimer});await syncTimers();});});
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
          card.querySelector('[data-wa="remove"]')?.addEventListener('click', () => {
            widgets = widgets.filter((x) => x.id !== w.id);
            sfx.click();
            renderWidgets();
          });
          card.querySelector('[data-wa="add-task"]')?.addEventListener('click', async () => {
            const t = await ask('Новая задача');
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
            const label = noteInp?.value.trim().slice(0,180) || 'Таймер завершён';
            await host.timer('add',{at:Date.now()+total*1000,text:label==='Таймер завершён'?label:'Таймер завершён. '+label});
            await syncTimers();sfx.click();toast(`Запущено: ${label}`);
          }));


          grid.appendChild(card);
        });
        layoutWidgets(grid);save();animatePositions(grid,'.w-card',before);icons();renderSystem();
      }

      let syncingTimers=false;
      async function syncTimers(){
        if(syncingTimers)return;syncingTimers=true;
        try{
          const list=await host.timer('list');
          const upcoming=list.filter(t=>t.at>Date.now()).map(t=>({id:t.id,label:t.text,deadline:t.at,rem:Math.max(0,Math.ceil((t.at-Date.now())/1000)),native:true}));
          const changed=timers.map(t=>t.id).join(',')!==upcoming.map(t=>t.id).join(',');
          timers=upcoming;if(changed)save();
          if(changed && activeMode==='desktop')renderWidgets();
          document.querySelectorAll('[data-timer]').forEach(el=>{const t=timers.find(t=>t.id===el.dataset.timer);el.textContent=t?[Math.floor(t.rem/3600),Math.floor(t.rem%3600/60),t.rem%60].map(pad).join(':'):'Готово';});
        }finally{syncingTimers=false;}
      }
      async function initializeTimers(){
        for(const t of timers.filter(t=>!t.native)){
          await host.timer('add',{at:Math.max(Date.now()+1500,t.deadline||Date.now()),text:'Таймер завершён. '+t.label});
        }
        await syncTimers();
      }
      run(initializeTimers);setInterval(()=>run(syncTimers),1000);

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
      let rowHeight = 128;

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

      function placeCards() {
        const used = new Set();
        const layout = new Map();
        let lastSlot = 0;
        for (const card of cards()) {
          const slot = slots.get(slotKey(card));
          if (!Number.isInteger(slot) || slot < 0 || slot > 5000 || used.has(slot)) continue;
          used.add(slot);
          layout.set(card,slot);
        }
        let next = 0;
        for (const card of cards()) {
          while (used.has(next)) next++;
          const slot = layout.get(card) ?? next++;
          card.dataset.slot = slot;
          lastSlot = Math.max(lastSlot,slot);
          card.style.gridArea = (Math.floor(slot/columns)+1) + ' / ' + (slot%columns+1);
        }
        drawInventoryCells(lastSlot);
      }

      new ResizeObserver(() => {
        if (!board.clientWidth) return;
        const metrics = getComputedStyle(inventoryPane);
        const gap = parseInt(metrics.getPropertyValue('--gap'),10) || 10;
        rowHeight = (parseInt(metrics.getPropertyValue('--cell-h'),10) || 118) + gap;
        const width = (parseInt(metrics.getPropertyValue('--cell-w'),10) || 108) + gap;
        columns = Math.max(1,Math.floor(board.clientWidth/width));
        board.style.setProperty('--inventory-columns',columns);
        placeCards();
      }).observe(board);

      function dropSlot(event) {
        const rect = board.getBoundingClientRect();
        const x = Math.floor((event.clientX-rect.left)*columns/Math.max(1,board.clientWidth));
        const y = Math.max(0,Math.floor((event.clientY-rect.top+board.scrollTop)/rowHeight));
        return Math.min(5000,y*columns+Math.max(0,Math.min(columns-1,x)));
      }

      function shiftedSlots(source, target) {
        const layout = new Map(cards().filter(card=>card!==source).map(card=>[Number(card.dataset.slot),card]));
        let free = target;
        while (layout.has(free)) free++;
        for (let slot = free; slot > target; slot--) layout.set(slot,layout.get(slot-1));
        layout.set(target,source);
        return layout;
      }

      function saveSlot(source, slot) {
        if (!source?.isConnected) return;
        const previous = positions(board,'.v-card-wrap');
        for (const [index,card] of shiftedSlots(source,slot)) slots.set(slotKey(card),index);
        try { localStorage.setItem('capri.inventory.slots',JSON.stringify(Object.fromEntries(slots))); } catch {}
        placeCards();
        animatePositions(board,'.v-card-wrap',previous);
      }

      let lastShift;
      function previewSlot(source, slot) {
        if (!source?.isConnected || lastShift === slot) return;
        lastShift = slot;
        const previous = positions(board,'.v-card-wrap');
        for (const [index,card] of shiftedSlots(source,slot)) {
          if (card !== source) card.style.gridArea = (Math.floor(index/columns)+1) + ' / ' + (index%columns+1);
        }
        animatePositions(board,'.v-card-wrap',previous,260);
      }

      function restoreSlots() {
        if (lastShift === undefined) return;
        lastShift = undefined;
        const previous = positions(board,'.v-card-wrap');
        placeCards();
        animatePositions(board,'.v-card-wrap',previous,260);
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
      const isPhoto = file => file.kind === 'media' && !isVideo(file);
      const isEditable = file => !file.directory && /\.(?:txt|md|log|csv|json|ya?ml|ini|xml|toml)$/i.test(file.name);
      function fileIcon(file) {
        if (file.directory) return 'folder';
        if (['LNK','URL','EXE'].includes(file.ext)) return 'app-window';
        return file.kind==='text'?'file-text':file.kind==='link'?'link':'file';
      }

      function inventoryFileVisual(file) {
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
        const usedSlots = new Set();
        const popupSlots = new Map();
        for (const file of contents) {
          const slot = slots.get(JSON.stringify([folder.id,file.id]));
          if (!Number.isInteger(slot) || slot<0 || slot>5000 || usedSlots.has(slot)) continue;
          popupSlots.set(file.id,slot);
          usedSlots.add(slot);
        }
        let nextSlot = 0;
        for (const file of contents) {
          if (popupSlots.has(file.id)) continue;
          while (usedSlots.has(nextSlot)) nextSlot++;
          popupSlots.set(file.id,nextSlot);
          usedSlots.add(nextSlot);
        }
        contents.sort((a,b)=>popupSlots.get(a.id)-popupSlots.get(b.id));
        const count = contents.length;
        const gridCols = Math.min(Math.max(2,columns),5);
        title.textContent = folder.name;
        title.onclick = () => navigate(folder.id);
        $('popup-meta').textContent = count + ' ' + ({one:'элемент',few:'элемента',many:'элементов'}[new Intl.PluralRules('ru').select(count)] || 'элемента');
        items.classList.add('is-grid');
        items.style.setProperty('--pop-cols',gridCols);
        items.replaceChildren();
        for (const [index,file] of contents.entries()) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'popup-tile';
          const slot = popupSlots.get(file.id);
          button.dataset.slot = slot;
          button.style.gridArea = `${Math.floor(slot/gridCols)+1} / ${slot%gridCols+1}`;
          button.style.animationDelay = Math.min(index,16)*20+'ms';
          button.title = file.name;
          const name = escape(file.name);
          const icon = `<i data-lucide="${fileIcon(file)}"></i>`;
          button.innerHTML = `<span class="popup-tile-thumb">${icon}</span><span class="popup-tile-name">${name}</span>`;
          button.onclick = () => { closeFolderPreview(); run(()=>isPhoto(file)||isVideo(file)||isEditable(file) ? preview(file.id,contents) : action('open',{id:file.id})); };
          button.draggable = true;
          button.ondragstart = event => startFileDrag(event,file,null);
          button.oncontextmenu = event => { closeFolderPreview(); itemMenu(event,file.id); };
          items.append(button);
          enqueuePreview(button.firstElementChild,file.id);
        }
        if (!count) {
          const empty=document.createElement('div');
          empty.className='popup-empty';
          empty.textContent='Папка пуста — перетащите сюда файл';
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
        return file.bytes ? (file.bytes/1024).toLocaleString('ru',{maximumFractionDigits:1})+' КБ' : '';
      }

      function folderTile(folder) {
        const wrap = document.createElement('div');
        wrap.className = 'v-card-wrap inventory-folder';
        wrap.dataset.entry = 'folder:'+folder.id;
        wrap.innerHTML = `<article class="desk-item" role="button" tabindex="0" draggable="true"><span class="icon-box"><span class="folder-flat"><span class="folder-flat-tab"></span><span class="folder-flat-body"><span class="folder-flat-slot"></span><span class="folder-flat-count">${countFolder(folder.id)}</span></span></span></span><span class="item-label">${escape(folder.name)}</span></article>`;
        const card = wrap.firstElementChild;
        card.title = folder.name;
        card.onclick = event => selectInventoryItem(event,wrap);
        card.ondblclick = () => navigate(folder.id);
        card.onkeydown = event => {if(event.key==='Enter'){event.preventDefault();event.stopPropagation();navigate(folder.id);}};
        card.onpointerenter = () => {
          clearTimeout(previewTimer);
          previewTimer = setTimeout(()=>showFolderPreview(folder,card),65);
        };
        card.onpointerleave = closePreviewSoon;
        card.oncontextmenu = event => { closeFolderPreview(); folderMenu(event,folder.id); };
        card.ondragstart = event => {
          folderDrag = wrap;
          event.dataTransfer.setData('application/x-capri-folder',folder.id);
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setDragImage(card,card.offsetWidth/2,36);
          dragBoard(true);
        };
        card.ondragend = () => { folderDrag = null; dragBoard(false); };
        card.ondragover = event => {
          if (!event.dataTransfer.types.includes('Files')) return;
          allowVaultDrop(event);
          wrap.classList.add('is-vault-drop-folder');
          cell.hidden = true;
          restoreSlots();
          event.stopPropagation();
        };
        card.ondragleave = () => wrap.classList.remove('is-vault-drop-folder');
        card.ondrop = event => {
          if (folderDrag) return;
          event.stopPropagation();
          wrap.classList.remove('is-vault-drop-folder');
          dropVault(event,folder.id,true);
        };
        return wrap;
      }
      let anchor=null, history=[null], historyIndex=0, undoId=null;
      function navigate(id, push = true, direction = 1) {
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
        renderVault(!changed);
        if (!changed) return;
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
        for(const [label,icon,fn,disabled] of entries){const b=document.createElement('button');b.className='ctx-btn';b.disabled=!!disabled;b.innerHTML=`<i data-lucide="${icon}"></i><span>${escape(label)}</span>`;b.onclick=()=>{hideVaultMenu(el);run(fn);};el.append(b);}
        el.hidden=false;animateMenu(el);icons();el.style.left=Math.max(4,Math.min(event.clientX,innerWidth-el.offsetWidth-8))+'px';el.style.top=Math.max(4,Math.min(event.clientY,innerHeight-el.offsetHeight-8))+'px';
      }
      function selectedAction(name,id,extra={}){return action(name,{id,ids:selection.has(id)?[...selection]:[id],...extra}).then(result=>{if(name==='cut'){cut.clear();(selection.has(id)?[...selection]:[id]).forEach(i=>cut.add(i));renderVault();}return result;});}
      async function editItem(id,folder=false){const item=(folder?folders:chips).find(c=>c.id===id);const name=await ask('Переименовать',item.name);if(name)await action(folder?'renameTab':'rename',{id,name});}
      function moveMenu(e,id,folder=false){menu(e,[[folder?'В корень':'Выберите папку','folder',()=>folder&&action('moveTab',{id,parentId:null}),!folder],...folders.filter(f=>f.id!==id).map(f=>[f.name,'folder',()=>folder?action('moveTab',{id,parentId:f.id}):selectedAction('moveToTab',id,{tabId:f.id})])]);}
      function itemMenu(e,id){const c=chips.find(c=>c.id===id);menu(e,[
        ['Просмотр','eye',()=>preview(id)],['Открыть','external-link',()=>action('open',{id})],['В чат','message-square',()=>action('take',{id})],
        ['Копировать','copy',()=>selectedAction('copy',id)],['Вырезать','scissors',()=>selectedAction('cut',id)],['Переименовать','pencil',()=>editItem(id)],
        ['Теги','tags',async()=>{const tags=await ask('Теги через запятую',(c.tags||[]).join(', '));if(tags)await action('tags',{id,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)});}],
        ['Показать в Проводнике','folder-open',()=>action('reveal',{id})],['На рабочий стол','monitor',()=>selectedAction('desktop',id)],
        ['Переместить в папку на диске…','folder-output',()=>selectedAction('moveToDirectory',id)],['Перенести в папку хранилища…','folder-input',()=>moveMenu(e,id)],
        [c.pinned?'Открепить':'Закрепить','pin',()=>action('pin',{id})],['Удалить','trash-2',()=>selectedAction('delete',id)]
      ]);}
      function folderMenu(e,id){menu(e,[['Открыть','folder-open',()=>navigate(id)],['Переименовать','pencil',()=>editItem(id,true)],['Показать в Проводнике','folder-open',()=>action('folder',{tabId:id})],['Удалить папку · файлы перейдут в основную','trash-2',()=>action('deleteTab',{id}),folders.length<=1]]);}
      function syncSelection() {
        const valid = new Set([...chips.map(file=>file.id),...folders.map(folder=>'folder:'+folder.id)]);
        for (const id of selection) if (!valid.has(id)) selection.delete(id);
        for (const card of cards()) {
          const selected = selection.has(card.dataset.entry);
          card.classList.toggle('is-selected',selected);
          card.classList.toggle('is-cut',cut.has(card.dataset.entry));
          card.firstElementChild.setAttribute('aria-selected',String(selected));
        }
        const fileCount = cards().filter(card=>card.dataset.chipId).length;
        const folderCount = cards().length-fileCount;
        const number = (count,words) => count+' '+words[new Intl.PluralRules('ru').select(count)];
        const parts = [number(fileCount,{one:'файл',few:'файла',many:'файлов',other:'файла'})];
        if (folderCount) parts.push(number(folderCount,{one:'папка',few:'папки',many:'папок',other:'папки'}));
        if (selection.size) parts.push('выбрано '+selection.size);
        $('inventory-count').textContent = parts.join(' · ');
      }

      function selectInventoryItem(event,card) {
        const id = card.dataset.entry;
        if (event.shiftKey && anchor) {
          const ordered = cards().sort((a,b)=>Number(a.dataset.slot)-Number(b.dataset.slot));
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
      async function pumpPreviews(){
        while(previewWorkers<2 && previewQueue.length){const {el,id}=previewQueue.shift();if(!el.isConnected)continue;previewWorkers++;
          (async()=>{try{if(!previewCache.has(id)){if(previewCache.size>200)previewCache.delete(previewCache.keys().next().value);previewCache.set(id,host.preview(id).catch(()=>''));}let url=await previewCache.get(id);if(!url){const icon=await host.action('icon',{id});url=icon?.url;}if(el.isConnected && url?.startsWith('data:image/')){const img=new Image();img.alt='';img.draggable=false;img.decoding='async';img.src=url;el.replaceChildren(img);}}catch(error){if(el.isConnected)el.title=error.message;}finally{previewWorkers--;pumpPreviews();}})();
        }
      }
      const mediaObserver=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{if(isIntersecting){mediaObserver.unobserve(target);enqueuePreview(target,target.dataset.preview);}}),{rootMargin:'100px'});
      let previewVersion = 0;
      async function preview(id, entries = chips.filter(file => file.folderId === (activeFolderId || 'main'))) {
        const file = chips.find(item=>item.id===id);
        if (!file) return;
        const version = ++previewVersion;
        const dialog = $('file-preview'), box = $('preview-content');
        $('preview-title').textContent = file.name;
        $('media-badge').textContent = file.ext;
        $('media-badge').classList.toggle('video',isVideo(file));
        $('media-sub').textContent = fileSize(file);
        $('media-video-bar').hidden = !isVideo(file);
        box.classList.toggle('is-text-preview',isEditable(file));
        box.classList.toggle('is-file-info',!isPhoto(file)&&!isVideo(file)&&!isEditable(file));
        box.replaceChildren();
        $('preview-open').onclick = () => run(()=>action('open',{id}));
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
          editor.setAttribute('aria-label','Текст файла');
          editor.value = reply.text;
          box.append(editor);
          $('preview-fix').hidden = $('preview-save').hidden = false;
          $('preview-fix').onclick = () => { editor.value=fixTextLocally(editor.value); editor.focus(); };
          $('preview-save').onclick = () => run(async()=>{
            await action('writeText',{id,text:editor.value});
            toast('Текст сохранён');
          });
        } else if (isVideo(file)) {
          const player = document.createElement('video');
          player.className = 'inventory-video';
          wireVideoControls(player);
          player.preload = 'metadata';
          player.src = 'capri://app/__inventory-media/' + encodeURIComponent(id);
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
      function wireVideoControls(player) {
        const play = $('media-play-btn'), seek = $('media-seek'), fill = $('media-progress-fill'), time = $('media-time');
        const stamp = seconds => [Math.floor(seconds/60),Math.floor(seconds%60)].map(n=>String(n).padStart(2,'0')).join(':');
        const update = () => {
          const duration = Number.isFinite(player.duration) ? player.duration : 0;
          fill.style.width = (duration ? player.currentTime/duration*100 : 0)+'%';
          seek.value = duration ? Math.round(player.currentTime/duration*1000) : 0;
          seek.disabled = !duration;
          time.textContent = stamp(player.currentTime)+' / '+stamp(duration);
          play.textContent = player.paused ? '▶' : 'Ⅱ';
        };
        play.onclick = () => player.paused ? player.play().catch(()=>toast('Не удалось воспроизвести видео')) : player.pause();
        seek.oninput = () => {
          if (!Number.isFinite(player.duration)) return;
          player.currentTime = player.duration*Number(seek.value)/1000;
          update();
        };
        for (const name of ['loadedmetadata','durationchange','timeupdate','seeked','play','pause']) player.addEventListener(name,update);
        update();
      }
      $('preview-close').onclick=()=>$('file-preview').close();
      $('file-preview').addEventListener('click',event=>{if(event.target===event.currentTarget)event.currentTarget.close();});
      $('file-preview').addEventListener('keydown',event=>{
        if(event.target.closest('textarea'))return;
        if(event.code==='Space'){event.preventDefault();event.stopPropagation();$('file-preview').close();return;}
        if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
        const button=$(event.key==='ArrowLeft'?'preview-prev':'preview-next');
        if(!button.hidden){event.preventDefault();button.click();}
      });
      $('file-preview').addEventListener('close',()=>{previewVersion++;$('preview-content').replaceChildren();});

      function startFileDrag(event,file,wrap) {
        event.preventDefault();
        if (vaultDrag) return;
        const ids = wrap && selection.has(file.id) ? [...selection].filter(id=>!id.startsWith('folder:')) : [file.id];
        vaultDrag = {id:file.id,ids,wrap,copy:event.ctrlKey};
        wrap?.classList.add('is-vault-drag-source');
        const icon = event.currentTarget.querySelector('img')?.src;
        dragBoard(true);
        host.drag({ids,icon,copy:event.ctrlKey});
      }
      function renderVault(animateOrder = true){
        const grid=$('vault-grid'),before=positions(grid,'.v-card-wrap');mediaObserver.disconnect();
        renderInventoryNavigation();
        if($('crown-status'))$('crown-status').textContent=`${activeMode==='desktop'?'рабочий стол':'чип данных'} · ${chips.length} чип.`;
        document.dispatchEvent(new CustomEvent('capri:file-count',{detail:chips.length}));
        closeFolderPreview();
        itemsLayer.replaceChildren();
        const current = activeFolderId || folders.find(folder=>folder.id==='main')?.id;
        const subfolders = folders.filter(folder => folder.id !== 'main' &&
          (activeFolderId ? folder.parentId === activeFolderId : !folder.parentId || folder.parentId === current));
        itemsLayer.append(...subfolders.map(folderTile));
        const cc=chips.filter(file=>file.folderId===current);
        for(const c of cc){
          const wrap=document.createElement('div');wrap.className='v-card-wrap';wrap.dataset.entry=c.id;wrap.dataset.chipId=c.id;
          wrap.innerHTML=`<article class="desk-item" tabindex="0" draggable="true">${inventoryFileVisual(c)}<div class="item-label">${escape(c.name)}</div></article>`;
          const card=wrap.firstElementChild;card.title=c.name;
          card.onclick=event=>selectInventoryItem(event,wrap);
          card.ondblclick=()=>run(()=>isPhoto(c)||isVideo(c)||isEditable(c) ? preview(c.id,cc) : action('open',{id:c.id}));
          card.oncontextmenu=e=>itemMenu(e,c.id);
          card.ondragstart=event=>startFileDrag(event,c,wrap);
          itemsLayer.append(wrap);
          if (isPhoto(c)||isVideo(c)||['EXE','LNK','URL'].includes(c.ext)) mediaObserver.observe(wrap.querySelector('[data-preview]'));
        }

        placeCards();syncSelection();icons();
        if(animateOrder)animatePositions(grid,'.v-card-wrap',before);
      }

      function allowVaultDrop(event) {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = vaultDrag || event.ctrlKey ? 'copy' : 'move';
      }

      function previewVaultOrder(event) {
        if (folderDrag) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
        } else {
          allowVaultDrop(event);
        }
        if (!event.defaultPrevented) return;
        const bounds = board.getBoundingClientRect();
        if (event.clientY < bounds.top + 28) board.scrollTop -= 14;
        else if (event.clientY > bounds.bottom - 28) board.scrollTop += 14;
        board.classList.add('is-inventory-dragging');
        const slot = dropSlot(event);
        const source = folderDrag || vaultDrag?.wrap;
        const occupied = cards().some(card=>card!==source && Number(card.dataset.slot)===slot);
        if (event.ctrlKey) restoreSlots();
        else previewSlot(source,slot);
        cell.className = 'inventory-cell grid-cell ' + (occupied?'hover-shift':'hover-empty');
        const width = board.clientWidth/columns;
        cell.style.left = (slot%columns)*width+'px';
        cell.style.width = width+'px';
        cell.style.top = Math.floor(slot/columns)*rowHeight+'px';
        cell.hidden = false;
      }

      function dropVault(event, tabId = activeFolderId, onFolder = false) {
        if (folderDrag) {
          event.preventDefault();
          saveSlot(folderDrag,dropSlot(event));
          lastShift = undefined;
          dragBoard(false);
          return;
        }
        if (!vaultDrag && !event.dataTransfer.files.length) return;
        event.preventDefault();
        const drag = vaultDrag;
        if (drag) {
          const copy = drag.copy || event.ctrlKey;
          const destination = tabId || folders.find(folder=>folder.id==='main')?.id || folders[0]?.id;
          if (!destination) return;
          const args = {id:drag.id,ids:drag.ids,tabId:destination};
          const differentFolder = chips.some(chip=>drag.ids.includes(chip.id) && chip.folderId!==destination);
          if (copy || onFolder || differentFolder) drag.commit = () => action(copy?'copyToTab':'moveToTab',args);
          else {
            const slot = dropSlot(event);
            drag.commit = () => saveSlot(drag.wrap,slot);
          }
          dragBoard(false);
          return;
        }
        dragBoard(false);
        const paths = [...event.dataTransfer.files].map(file=>host.pathForFile(file)).filter(Boolean);
        if (!paths.length) return;
        run(async()=>{
          const result = await host.add({files:paths,tabId:tabId||'main',move:!event.ctrlKey});
          if(result?.ok===false)throw Error(result.error);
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
        if(event.button!==0 || event.target.closest('.desk-item,button,input,textarea') || vaultDrag || folderDrag)return;
        const rect=board.getBoundingClientRect();
        marquee={id:event.pointerId,x:event.clientX-rect.left+board.scrollLeft,y:event.clientY-rect.top+board.scrollTop,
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
        for(const card of cards()){
          const item=card.firstElementChild.getBoundingClientRect();
          const itemLeft=item.left-rect.left+board.scrollLeft, itemTop=item.top-rect.top+board.scrollTop;
          if(itemLeft>=right || itemLeft+item.width<=left || itemTop>=bottom || itemTop+item.height<=top)continue;
          const id=card.dataset.entry;
          if(marquee.toggle && marquee.original.has(id))selection.delete(id);
          else selection.add(id);
        }
        syncSelection();
        if(event.clientY<rect.top+24)board.scrollTop-=12;
        else if(event.clientY>rect.bottom-24)board.scrollTop+=12;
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
        if(suppressBoardClick || event.target.closest('.desk-item') || event.ctrlKey || event.metaKey || event.shiftKey)return;
        selection.clear();syncSelection();
      };
      document.addEventListener('click',event=>{
        if (!event.target.closest?.('#file-menu')) hideVaultMenu($('file-menu'));
      });
      document.addEventListener('keydown',e=>{
        if(activeMode!=='vault'||e.target.closest?.('input,textarea,dialog'))return;
        if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();if(historyIndex>0)navigate(history[--historyIndex],false,-1);return;}
        const id=[...selection].find(id=>!id.startsWith('folder:')) || [...selection][0],mod=e.ctrlKey||e.metaKey;
        if(mod&&e.code==='KeyV'){e.preventDefault();run(()=>action('capture',{tabId:activeFolderId||'main',move:true}));}
        else if(mod&&e.code==='KeyA'){e.preventDefault();cards().forEach(card=>selection.add(card.dataset.entry));syncSelection();}
        else if(mod&&e.code==='KeyZ'&&undoId){e.preventDefault();run(()=>action('undoDrag',{undoId}));}
        else if(id?.startsWith('folder:') && (e.key==='Enter'||e.code==='Space')){
          e.preventDefault();e.stopPropagation();
          const folder=getFolder(id.slice(7));
          if(e.key==='Enter')navigate(folder.id);
          else showFolderPreview(folder,cards().find(card=>card.dataset.entry===id).firstElementChild);
        }
        else if(id && !id.startsWith('folder:')){if(mod&&['KeyC','KeyX'].includes(e.code)){e.preventDefault();run(()=>selectedAction(e.code==='KeyC'?'copy':'cut',id));}else if(e.key==='Delete')run(()=>selectedAction('delete',id));else if(e.key==='F2'){e.preventDefault();run(()=>editItem(id));}else if(e.code==='Space'){e.preventDefault();run(()=>preview(id));}else if(e.key==='Enter')run(()=>action('open',{id}));else if(e.key.startsWith('Arrow')){e.preventDefault();const els=[...document.querySelectorAll('[data-chip-id]')],cols=columns;let at=els.findIndex(el=>el.dataset.chipId===anchor);const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[e.key];at=Math.max(0,Math.min(els.length-1,at+step));if(!e.shiftKey)selection.clear();anchor=els[at]?.dataset.chipId;if(anchor)selection.add(anchor);syncSelection();els[at]?.firstElementChild.focus();}}
      });
      host.onDragDone(effect=>{
        const drag = vaultDrag;
        vaultDrag = null;
        drag?.wrap?.classList.remove('is-vault-drag-source');
        dragBoard(false);
        run(()=>effect !== 'Error' && drag?.commit ? drag.commit() : refresh());
      });
      host.onUndoReady(payload=>{undoId=payload.undoId;toast('Файлы перемещены · Ctrl+Z — отменить');});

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
        if (mode === 'vault') renderVault();
        else {
          mediaObserver.disconnect();
          closeFolderPreview();
          if ($('crown-status')) $('crown-status').textContent = 'рабочий стол · ' + chips.length + ' чип.';
        }
        if (mode === 'desktop') {renderWidgets();requestFit();}
      }

      document.querySelectorAll('.top-tab').forEach((t) => t.addEventListener('click', () => switchMode(t.dataset.mode)));

      window.capriDesktop={get fileCount(){return chips.length;},setMode:mode=>switchMode(mode,true)};
      // ---------- Кнопки справа сверху в Хранилище (Фото 2) ----------
      async function createNewFolderPrompt() {
        const name = await ask('Имя новой папки');
        if(name) await run(() => action('createTab',{name}));
      }
      async function importPaths(directory) {
        const paths=await (directory ? host.pickFolder() : host.pickFiles());
        if(!paths.length)return;
        const result=await host.add({files:paths,tabId:activeFolderId || 'main',foldersAsTabs:directory,move:true});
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

      $('capri-window').addEventListener('contextmenu', (e) => {
        if(floating&&e.target.closest('#widgets-grid')){
          const shell=$('capri-shell');
          menu(e,[
            [shell.classList.contains('is-pinned')?'Снять закрепление':'Закрепить поверх окон','pin',async()=>{
              const result=await controlWindow('pin-top');
              if(!result?.ok)return;
              shell.classList.toggle('is-pinned',result.pinned);
              playPinSound(result.pinned);
            }],
            ['Закрыть виджет','x',()=>controlWindow('close')],
          ]);
          return;
        }
        if(embedded && !e.target.closest?.('.embedded-workspace'))return;
        if(e.target.closest?.('#pane-vault')){
          if(e.target.closest?.('.desk-item,input,textarea'))return;
          menu(e,[
            ['Вставить','clipboard',()=>action('capture',{tabId:activeFolderId||'main',move:true})],
            ['Создать папку','folder-plus',createNewFolderPrompt],
            ['Перенести файлы с диска…','file-input',()=>importPaths(false)],
            ['Перенести папку с диска…','folder-input',()=>importPaths(true)],
            ['В инвентарь','arrow-left',()=>navigate(null,true,-1),!activeFolderId],
            ['Назад','undo-2',()=>{if(historyIndex>0)navigate(history[--historyIndex],false,-1);},historyIndex<=0],
            ['Показать в Проводнике','folder-open',()=>action('folder',{tabId:activeFolderId,all:!activeFolderId})],
            [soundOn?'Выключить звуки':'Включить звуки','volume-2',()=>{soundOn=!soundOn;save();sfx.click();}],
            [$('capri-shell').classList.contains('is-pinned')?'Снять закрепление окна':'Закрепить окно','pin',async()=>{const result=await controlWindow('pin-top');$('capri-shell').classList.toggle('is-pinned',result.pinned);}]
          ]);return;
        }
        // Desktop widgets are managed by the explicit pin menu.
      });
      function showWidgetMenu(){
        const ctx=$('capri-ctx'),button=$('widget-menu-button');ctx.replaceChildren();
        for(const definition of DEFAULT_WIDGETS){
          const row=document.createElement('div');row.className='widget-menu-row';ctx.append(row);
          const label=document.createElement('label');label.className='widget-pin-row';
          const input=document.createElement('input');input.type='checkbox';input.dataset.pinWidget=definition.type;input.checked=widgets.some(w=>w.type===definition.type);
          const text=document.createElement('span');text.textContent=definition.title;label.append(input,text);row.append(label);
          input.onchange=()=>{if(input.checked)widgets.push({...definition,id:'w-'+definition.type+'-'+Date.now()});else widgets=widgets.filter(w=>w.type!==definition.type);renderWidgets();};
          if(embedded){
            const pin=document.createElement('button');pin.type='button';pin.className='ctx-btn widget-menu-detach';pin.textContent='↗';pin.title='На рабочий стол';pin.setAttribute('aria-label',`Вынести: ${definition.title}`);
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
        const reset=document.createElement('button');reset.className='ctx-btn';reset.dataset.widgetReset='';reset.textContent='Сбросить порядок и размеры';reset.onclick=()=>{responsiveLayout=new Map();widgets=DEFAULT_WIDGETS.map(w=>({...w}));renderWidgets();ctx.hidden=true;button.setAttribute('aria-expanded','false');};ctx.append(reset);
        ctx.hidden=false;
        const r=button.getBoundingClientRect(),width=ctx.offsetWidth,height=ctx.offsetHeight;
        ctx.style.left=Math.max(8,Math.min(innerWidth-width-8,r.right-width))+'px';
        ctx.style.top=Math.max(8,Math.min(innerHeight-height-8,r.bottom+6))+'px';
        button.setAttribute('aria-expanded','true');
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
      $('btn-close')?.addEventListener('click', () => floating?controlWindow('close'):host.minimize());


      document.addEventListener('keydown',event=>{
        if (event.key !== 'Escape') return;
        const dialog = activeMode === 'vault' && $('file-preview').open ? $('file-preview') : $('text-dialog').open ? $('text-dialog') : null;
        const menuOpen = activeMode === 'vault' && (folderPreview.matches(':popover-open') || vaultMenus.some(id=>!$(id).hidden));
        if (!dialog && !menuOpen && $('capri-ctx').hidden) return;
        event.preventDefault();
        if (dialog) { dialog.close(''); return; }
        $('capri-ctx').hidden = true;
        closeFolderPreview();
        vaultMenus.forEach(id=>hideVaultMenu($(id)));
      },true);
      host.onChanged(()=>run(refresh));host.onError(toast);
      async function updateDisk(){disk=await host.diskUsage();await refresh();}
      run(updateDisk);setInterval(()=>run(updateDisk),30000);
      async function updateSystem(){if(document.hidden || (embedded && activeMode!=='desktop'))return;system=await host.systemUsage();renderSystem();}
      run(updateSystem);setInterval(()=>run(updateSystem),2000);
      run(async()=>{const result=await controlWindow('pin-state');$('capri-shell').classList.toggle('is-pinned',result.pinned);$('btn-pin')?.classList.toggle('is-pinned',result.pinned);});
      const notes=createNotesController(host,{toast});
      run(async()=>{await notes.init(noteText);noteText='';save();});
      icons();
      renderWidgets();
      renderVault();
      if (!embedded) {
        const reveal = () => {
          if (!document.hidden) windowArrival($('capri-shell'),{sound:false});
        };
        document.addEventListener('visibilitychange',reveal);
        reveal();
      }

      setTimeout(() => $('capri-window').classList.remove('is-booting'), 400);
    })();
  
