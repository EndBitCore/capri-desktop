import { icon } from './icons.js';
export const LEVELS = ['fast', 'basic', 'heavy', 'extra', 'max'];
const names = ['Low', 'Medium', 'High', 'Extra', 'Max'];
const notes = ['Быстрые ответы', 'Баланс для большинства чатов', 'Больше контекста и проверка', 'Расширенный бюджет ответа', 'Максимальный бюджет ответа'];
let state, action, mounted = false, pending = null, gesture = null, navigate;
export function mountDeck(s, act, go) {
 state = s; action = act; navigate = go;
 if (!mounted) { mounted = true; build(); }
 const i = Math.max(0, LEVELS.indexOf(s.more.chatEffort));
 document.getElementById('nr-level').textContent = names[i] + ' ⌄';
 document.getElementById('nr-model-label').textContent = s.model || 'Модель';
 const select = document.getElementById('nr-model');
 select.replaceChildren(...(s.models || []).map(model => { const o = document.createElement('option'); o.value = model; o.textContent = model; o.selected = model === s.model; return o; }));
 if (!gesture) preview(i);
}
function preview(i, amount = i + 1) {
 const panel = document.getElementById('nr-power');
 panel.querySelector('b').textContent = names[i];
 panel.querySelector('small').textContent = notes[i];
 panel.querySelectorAll('[data-level]').forEach((b, j) => { b.classList.toggle('lit', j <= i); b.style.setProperty('--fill', Math.max(0,Math.min(1,amount-j))); b.setAttribute('aria-checked', String(j === i)); });
}
function build() {
 const group = document.querySelector('.composer__group--left');
 const wrap = document.createElement('div'); wrap.className = 'nr-controls';
 wrap.innerHTML = `<button type="button" id="nr-level" aria-haspopup="dialog" aria-expanded="false" aria-controls="nr-power" title="Нажмите или удерживайте и ведите по шкале">Medium ⌄</button>
 <div id="nr-power" role="dialog" aria-label="Уровень рассуждения" hidden><b>Medium</b><small></small><div class="nr-segments" role="radiogroup" aria-label="Бюджет рассуждения">${names.map((n,i) => `<button type="button" role="radio" aria-checked="false" data-level="${i}" aria-label="${n}"><i></i><span>${n}</span></button>`).join('')}</div><label class="nr-model-row"><span id="nr-model-label"></span><select id="nr-model" aria-label="Выбранная модель"></select></label></div>`;
 group.append(wrap);
 document.getElementById('c-form').prepend(document.getElementById('c-add-menu'));
 const power = wrap.querySelector('#nr-power'); document.getElementById('c-form').prepend(power);
 const trigger = wrap.querySelector('#nr-level'), panel = power;
 let opening = false, motion = null, suppress = false;
 const reduced = () => document.documentElement.dataset.nrQuiet === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
 const reveal = on => {
  if (opening === on) return;
  opening = on;
  const from = panel.hidden ? 0 : panel.getBoundingClientRect().height;
  const before=getComputedStyle(panel);
  const startPad=from?before.paddingTop:'0px';
  const startMargin=from?before.marginBottom:'0px';
  motion?.cancel(); panel.hidden = false;
  panel.style.height='auto'; const full=panel.getBoundingClientRect().height;
  const pad=getComputedStyle(panel).paddingTop;
  trigger.setAttribute('aria-expanded',String(on));
  if(reduced()) { panel.hidden=!on; return; }
  motion=panel.animate([{height:from+'px',paddingTop:startPad,paddingBottom:startPad,marginBottom:startMargin,opacity:full?from/full:0},{height:(on?full:0)+'px',paddingTop:on?pad:'0px',paddingBottom:on?pad:'0px',marginBottom:on?'10px':'0px',opacity:on?1:0}],{duration:260,easing:'cubic-bezier(.2,.7,.2,1)',fill:'both'});
  motion.finished.then(()=>{ panel.hidden=!on; motion.cancel(); panel.style.height=''; }).catch(()=>{});
 };
 const close = () => { reveal(false); pending=null; };
 const commit = async i => { close(); await action('set',{key:'chatEffort',value:LEVELS[i]}); };
 const scrub = e => {
  const r=panel.querySelector('.nr-segments').getBoundingClientRect();
  if(!r.width) return;
  const amount=Math.max(.01,Math.min(5,(e.clientX-r.left)/r.width*5));
  pending=Math.min(4,Math.floor(amount)); preview(pending,amount);
 };
 trigger.onclick = () => { if(suppress) {suppress=false;return;} reveal(!opening); };
 trigger.onpointerdown = e => {
  if(e.button!==0) return;
  const wasOpen=opening;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,at:performance.now(),wasOpen,moved:false};
  trigger.setPointerCapture(e.pointerId); reveal(true);
 };
 trigger.onpointermove = e => {
  if(!gesture||e.pointerId!==gesture.id) return;
  if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>4) gesture.moved=true;
  if(gesture.moved) scrub(e);
 };
 trigger.onpointerup = e => {
  if(!gesture||e.pointerId!==gesture.id) return;
  const g=gesture; gesture=null; suppress=true;
  if(g.moved&&pending!==null) commit(pending);
  else if(performance.now()-g.at>=200) { if(pending!==null) commit(pending); }
  else reveal(!g.wasOpen);
 };
 trigger.onpointercancel = () => { gesture=null; close(); preview(Math.max(0,LEVELS.indexOf(state.more.chatEffort))); };
 // The same continuous gesture works when starting directly on an open scale.
 const track=panel.querySelector('.nr-segments'); track.style.touchAction='none';
 track.onpointerdown=e=>{ if(e.button!==0)return; track.setPointerCapture(e.pointerId); gesture={id:e.pointerId,track:true}; scrub(e); };
 track.onpointermove=e=>{if(gesture?.track&&e.pointerId===gesture.id)scrub(e);};
 track.onpointerup=e=>{if(gesture?.track&&e.pointerId===gesture.id){gesture=null;suppress=true;if(pending!==null)commit(pending);}};
 track.onpointercancel=trigger.onpointercancel;
 window.addEventListener('pointermove',e=>{ if(gesture?.track) track.onpointermove(e); else trigger.onpointermove(e); });
 window.addEventListener('pointerup',e=>{ if(gesture?.track) track.onpointerup(e); else trigger.onpointerup(e); });
 window.addEventListener('blur',()=>{ if(gesture) trigger.onpointercancel(); });
 panel.querySelectorAll('[data-level]').forEach((b,i)=>{
  b.onclick=e=>{if(suppress){suppress=false;return;}commit(i);};
  b.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?4:Math.max(0,Math.min(4,i+(e.key==='ArrowRight'?1:-1)));panel.querySelectorAll('[data-level]')[j].focus();preview(j);} };
 });
 document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target)&&!panel.contains(e.target))close();});
 panel.onkeydown=wrap.onkeydown=e=>{if(e.key==='Escape'){gesture=null;close();trigger.focus();}};
 panel.querySelector('select').onchange = e => action('model',e.target.value);
 const web=document.getElementById('c-web'); web.replaceChildren(icon('globe'),document.createTextNode('Поиск'));
 document.getElementById('c-attach').replaceChildren(icon('plus'));
 document.getElementById('c-dictate').replaceChildren(icon('microphone'));
 const send=document.querySelector('#c-send .send-icon'); send.replaceChildren(icon('send').firstChild); send.setAttribute('viewBox','0 0 24 24');
 const menu=document.getElementById('c-sidebar-toggle'); menu.replaceChildren(icon('menu')); document.querySelector('.bar-top').prepend(menu);
 const fresh=document.createElement('button'); fresh.type='button'; fresh.id='nr-newchat'; fresh.setAttribute('aria-label','Новый чат'); fresh.title='Новый чат'; fresh.append(icon('newchat')); fresh.onclick=()=>document.getElementById('c-new').click(); document.querySelector('.bar-top').insertBefore(fresh,document.getElementById('x'));
 const sidebar=document.getElementById('c-sidebar');
 const links=document.createElement('nav'); links.className='nr-drawer-links';
 for(const [name,label,page] of [['settings','Настройки','settings'],['code','Программирование','chat'],['globe','Браузер','browser'],['user','Капри','main'],['search','Поиск файлов','files']]) {
  const b=document.createElement('button');b.type='button';b.append(icon(name),document.createTextNode(label));b.onclick=()=>{navigate(page);if(name==='code')document.getElementById('chat-tab-code').click();};links.append(b);
 }
 sidebar.append(links,document.getElementById('c-forget'));
 const models=document.createElement('button');models.type='button';models.id='nr-model-toggle';models.setAttribute('aria-label','Выбрать модель');models.title='Выбрать модель';models.className='composer-btn';models.append(icon('project'));models.onclick=()=>{reveal(true);panel.querySelector('select').focus();};document.querySelector('.composer__group--right').prepend(models);
 const skills = document.createElement('button'); skills.type = 'button'; skills.className = 'composer-menu__item'; skills.append(icon('file'),document.createTextNode('Скиллы'));
 skills.onclick = () => { document.getElementById('c-add-menu').hidden = true; const nav = document.querySelector('#tabs [data-page="settings"]'); if (nav) nav.click(); else { document.querySelector('#tabs .next').click(); setTimeout(() => document.querySelector('#tabs [data-page="settings"]')?.click(),300); } setTimeout(() => [...document.querySelectorAll('#settings-sections button')].find(b=>b.textContent.includes('Скиллы'))?.click(),400); };
 document.getElementById('c-add-menu').append(skills);
}
