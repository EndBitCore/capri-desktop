import { treemap } from './program-map.mjs';
export const bytes = n => Number.isFinite(n) && n >= 0 ? new Intl.NumberFormat('ru',{maximumFractionDigits:1}).format(n / 1024 ** (n>=1024**3?3:n>=1024**2?2:n>=1024?1:0))+' '+(n>=1024**3?'ГБ':n>=1024**2?'МБ':n>=1024?'КБ':'Б') : '—';
export function mapItems(rows){
 const sorted=rows.filter(r=>r.bytes>0).sort((a,b)=>b.bytes-a.bytes),total=sorted.reduce((n,r)=>n+r.bytes,0);
 const large=sorted.filter((r,i)=>i<11&&r.bytes/total>=.025),rest=sorted.filter(r=>!large.includes(r));
 return rest.length?[...large,{id:'__other',name:`Остальные (${rest.length})`,bytes:rest.reduce((n,r)=>n+r.bytes,0),group:true,children:rest}]:large;
}
export function parentFolder(value){const clean=value.replace(/[\\/]+$/,'');return /^[A-Za-z]:$/.test(clean)?'':clean.replace(/[\\/][^\\/]*$/,'')+'/';}
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
export function mountFiles(root,host,{attach=()=>{},effect=()=>Promise.resolve()}={}){
 root.replaceChildren();root.classList.add('file-workspace');
 const removed=new Set();
 let compact=false,mapVisible=true,sortReverse=false;
 try{compact=localStorage.getItem('files-compact')==='1';mapVisible=localStorage.getItem('files-map')!=='0';}catch{}
 root.classList.toggle('compact',compact);
 let scope='',rows=[],selection=null,seq=0,timer,programs=null,busy=false,scopes=[],mapSeq=0,partial=false,source='',group=null;
 const heading=el('header',null,'storage-heading');heading.append(el('h2','Файлы и место на диске'),el('p','Поиск по индексу · просмотр папок · управление программами','hint'));
 const query=el('input');query.type='search';query.placeholder='Название, расширение или текст документа';query.setAttribute('aria-label','Поиск файлов и программ');
 const mode=el('select');mode.setAttribute('aria-label','Объекты');for(const [v,t]of[['files','Файлы и папки'],['apps','Установленные программы']]){const o=el('option',t);o.value=v;mode.append(o);}
 const refresh=button('Обновить',()=>load(true)),up=button('↑',()=>navigate(parentFolder(scope)));up.title='На уровень выше';
 const toolbar=el('div',null,'storage-toolbar');toolbar.append(up,query,mode,refresh);
 const locations=el('nav',null,'storage-locations');locations.setAttribute('aria-label','Расположение');
 const path=el('div',null,'storage-breadcrumbs');
 const status=el('p',null,'storage-status');status.setAttribute('role','status');
 const summary=el('div',null,'storage-summary');const chart=el('div',null,'storage-chart');chart.setAttribute('aria-label','Размеры видимых объектов');
 const legend=el('div',null,'storage-legend');const mapNote=el('p',null,'hint');
 const sort=el('select');sort.setAttribute('aria-label','Сортировка');for(const [v,t]of[['name','По имени'],['size','По размеру'],['path','По пути']]){const o=el('option',t);o.value=v;sort.append(o);}
 const kind=el('select');kind.setAttribute('aria-label','Тип файлов');for(const [v,t]of[['all','Все типы'],['folders','Папки'],['apps','Приложения'],['docs','Документы'],['images','Изображения'],['audio','Аудио'],['video','Видео']]){const o=el('option',t);o.value=v;kind.append(o);}
 const filters=el('div',null,'storage-filters');
 const mapToggle=button('Карта',()=>{mapVisible=!mapVisible;try{localStorage.setItem('files-map',mapVisible?'1':'0');}catch{}render();});mapToggle.setAttribute('aria-label','Показать или скрыть карту размеров');
 const density=button('Компактно',()=>{compact=!compact;root.classList.toggle('compact',compact);density.setAttribute('aria-pressed',String(compact));try{localStorage.setItem('files-compact',compact?'1':'0');}catch{}});density.setAttribute('aria-pressed',String(compact));
 mapToggle.classList.add('storage-map-toggle');heading.append(mapToggle);filters.append(kind,sort,density);
 const table=el('table',null,'storage-table'),head=el('thead'),header=el('tr');for(const [i,label]of ['Имя','Размер','Расположение'].entries()){const th=el('th');th.append(button(label,()=>{const value=i===0?'name':i===1?'size':'path';sortReverse=sort.value===value?!sortReverse:false;sort.value=value;render();}));header.append(th);}head.append(header);const body=el('tbody');table.append(head,body);const scroll=el('div',null,'storage-scroll');scroll.append(table);
 const inspector=el('aside',null,'storage-inspector');inspector.setAttribute('aria-label','Выбранный объект');
 const layout=el('div',null,'storage-layout'),list=el('div',null,'storage-list');list.append(filters,scroll);layout.append(list,inspector);
 root.append(heading,toolbar,locations,path,status,summary,chart,legend,mapNote,layout);
 const patterns={apps:/\.(exe|lnk|msi|cmd|bat|url)$/i,docs:/\.(pdf|docx?|xlsx?|pptx?|txt|md|odt|rtf|csv)$/i,images:/\.(png|jpe?g|webp|gif|bmp|svg|ico)$/i,audio:/\.(mp3|wav|flac|ogg|m4a|opus)$/i,video:/\.(mp4|mkv|avi|mov|webm)$/i};
 const sizeText=p=>(p.partial&&p.bytes>0?'≥ ':'')+bytes(p.bytes);
 async function animateRow(p){try{await effect([...body.children].find(row=>row.dataset.id===p.id)||inspector,{remove:true});}catch{}}
 async function openFile(p){const result=await host.indexOpen(p.path,false,query.value);if(result===false)throw Error('Не удалось открыть файл.');}
 function select(p){selection=p;renderInspector();for(const row of body.children)row.classList.toggle('selected',row.dataset.id===p.id);for(const tile of chart.children)tile.classList.toggle('selected',tile.dataset.id===p.id);}
 function renderInspector(){
  inspector.replaceChildren();if(!selection){inspector.append(el('h3','Действия'),el('p','Выберите файл, папку или программу в списке или на карте.','hint'));return;}
  const p=selection;inspector.append(el('h3',p.name),el('p',p.path||p.publisher||'Установленная программа','storage-detail-path'),el('strong',sizeText(p)),el('p',p.partial?'Размер подсчитан частично.':mode.value==='apps'?'Размер из реестра Windows.':'','hint'));
  const actions=el('div',null,'storage-actions');
  const act=(label,fn,danger=false)=>{const b=button(label,async()=>{if(busy)return;if(danger&&mode.value!=='apps'&&b.dataset.confirm!=='1'){b.dataset.confirm='1';b.textContent='Точно переместить в корзину?';return;}busy=true;setBusy(true);try{await fn();}catch(error){status.textContent=error.message;}finally{busy=false;setBusy(false);}},danger?'danger':'');b.disabled=busy;actions.append(b);};
  if(mode.value==='apps'){
   act('Открыть папку',async()=>{const r=await host.programsFolder(p.id);if(!r.ok)throw Error(r.error);});
   act('Удалить программу',async()=>{const r=await host.programsRemove(p.id);if(r.cancelled)return;if(!r.removed)throw Error(r.error||'Удаление не подтверждено');await animateRow(p);programs=null;await load(false,true);},true);
  }else{
   act(p.dir?'Открыть папку':'Открыть',()=>p.dir?navigate(p.path,true):openFile(p));
   act('Показать в проводнике',()=>host.indexOpen(p.path,true));
   act('Копировать путь',()=>navigator.clipboard.writeText(p.path));
   act('Добавить в чат',()=>attach(p.path));
   act('В корзину',async()=>{const r=await host.fileAct('trash',p.path);if(!r?.ok)throw Error(r?.error||'Не удалось удалить');await animateRow(p);removed.add(p.path);rows=rows.filter(row=>row.path!==p.path);selection=null;render();status.textContent='Объект перемещён в корзину.';},true);
  }
  inspector.append(actions);if(p.snippet)inspector.append(el('p',p.snippet,'storage-snippet'));
 }
 function setBusy(on){for(const e of [query,mode,refresh,up,kind,sort,...locations.querySelectorAll('button'),...inspector.querySelectorAll('button')])e.disabled=on;up.disabled=on||!scope||mode.value==='apps';kind.disabled=on||mode.value==='apps';}
 function render(){
  const isApps=mode.value==='apps',q=query.value.trim().toLocaleLowerCase();
  let filtered=rows.filter(p=>!removed.has(p.path)).filter(p=>!isApps||(!scope||p.drive===scope.slice(0,2))&&(p.name+' '+(p.publisher||'')).toLocaleLowerCase().includes(q)).filter(p=>isApps||kind.value==='all'||(kind.value==='folders'?p.dir:!p.dir&&patterns[kind.value]?.test(p.name)));
  if(group)filtered=filtered.filter(p=>group.has(p.id));
  filtered.sort((a,b)=>sort.value==='size'?(b.bytes??-1)-(a.bytes??-1)||a.name.localeCompare(b.name):sort.value==='path'?String(a.path||'').localeCompare(String(b.path||'')):Number(b.dir||false)-Number(a.dir||false)||a.name.localeCompare(b.name));
  if(sortReverse)filtered.reverse();
  up.disabled=busy||!scope||isApps;kind.disabled=isApps||busy;
  path.replaceChildren(button(isApps?'Программы':'Весь компьютер',()=>navigate('')));if(scope){let current='';for(const segment of scope.split(/[\\/]+/).filter(Boolean)){current+=segment+'/';const target=current;path.append(el('span','/'),button(segment,()=>navigate(target)));}}if(group)path.append(button('Сбросить группу',()=>{group=null;render();}));
  locations.replaceChildren(...scopes.map(s=>button(s.label||({all:'Все диски',desktop:'Рабочий стол',downloads:'Загрузки',documents:'Документы'}[s.name])||s.id,()=>navigate(s.id),s.id===scope?'active':'')));
  const known=filtered.filter(p=>Number.isFinite(p.bytes)),total=known.reduce((n,p)=>n+p.bytes,0);
  summary.textContent=`${filtered.length} объектов · ${bytes(total)} учтено${known.length<filtered.length?' · '+(filtered.length-known.length)+' без размера':''}`;
  chart.replaceChildren();legend.replaceChildren();const items=mapItems(filtered);chart.hidden=!items.length||!mapVisible;legend.hidden=!mapVisible;mapNote.hidden=!mapVisible;mapToggle.setAttribute('aria-pressed',String(mapVisible));
  [...header.children].forEach((th,i)=>th.setAttribute('aria-sort',(i===0&&sort.value==='name'||i===1&&sort.value==='size'||i===2&&sort.value==='path')?((sort.value==='size')!==sortReverse?'descending':'ascending'):'none'));
  for(const [i,box]of treemap(items,0,0,100,45).entries()){
   const p=box.item,b=button('',()=>{if(p.group){group=new Set(p.children.map(p=>p.id));render();}else select(p);},'storage-tile');b.dataset.id=p.id;
   b.style.cssText=`left:${box.x}%;top:${box.y/45*100}%;width:${box.w}%;height:${box.h/45*100}%;--tile-color:hsl(${345+i*19} 32% ${25+i%3*5}%)`;
   b.title=p.name+' · '+sizeText(p);b.setAttribute('aria-label',b.title);b.append(el('span',p.name),el('small',sizeText(p)));chart.append(b);legend.append(button(p.name+' · '+sizeText(p)+' · '+(total?p.bytes/total*100:0).toFixed(1)+'%',()=>{if(p.group){group=new Set(p.children.map(p=>p.id));render();}else select(p);}));
  }
  mapNote.textContent=isApps?'Карта показывает оценки Windows для программ.':items.length?(partial?'Частичный подсчёт: ≥ означает нижнюю границу размера. ':'')+(source==='cache'?'Размеры из кэша. «Обновить» пересчитает папку.':'Карта показывает размеры объектов текущей папки.'):q?'Поиск использует индекс имён и содержимого. Откройте папку, чтобы увидеть карту.':'Выберите диск или папку для просмотра карты.';
  body.replaceChildren();if(filtered.length>500)status.textContent+=' · Показаны первые 500 строк; уточните поиск для остальных.';for(const p of filtered.slice(0,500)){const row=el('tr');row.dataset.id=p.id;const name=el('td'),open=button((isApps?'◈ ':p.dir?'▸ ':'')+p.name,()=>select(p));open.ondblclick=()=>{if(!isApps){if(p.dir)navigate(p.path);else openFile(p).catch(error=>{status.textContent=error.message;});}};open.onkeydown=e=>{if(e.key==='Enter'&&!isApps){e.preventDefault();if(p.dir)navigate(p.path);else openFile(p).catch(error=>status.textContent=error.message);}};name.append(open);row.onclick=()=>select(p);row.oncontextmenu=e=>{e.preventDefault();select(p);inspector.scrollIntoView({block:'nearest'});inspector.querySelector('button')?.focus();};row.append(name,el('td',sizeText(p)),el('td',p.path||p.publisher||'—','storage-path'));body.append(row);}
  if(!filtered.length){const row=el('tr'),cell=el('td',q?'Ничего не найдено.':'Нет объектов для отображения.');cell.colSpan=3;row.append(cell);body.append(row);}
  if(selection){selection=filtered.find(p=>p.id===selection.id)||null;}
  renderInspector();if(selection)select(selection);if(busy)setBusy(true);
 }
 async function navigate(folder,force=false){if(busy&&!force)return;scope=folder;query.value='';group=null;selection=null;return load(false,force);}
 async function load(refreshIndex=false,force=false){
  if(busy&&!force)return;const request=++seq;++mapSeq;group=null;selection=null;partial=false;source='';chart.hidden=true;inspector.replaceChildren();status.textContent='Поиск по индексу…';
  const q=query.value.trim(),isApps=mode.value==='apps';
  try{
   if(isApps&&refreshIndex)programs=null;
   const result=await host.indexSearch(isApps?'':q,scope,refreshIndex,{kind:kind.value});if(request!==seq)return;scopes=result.scopes||scopes;
   if(isApps){programs=programs||await host.programsList();if(request!==seq)return;rows=programs;status.textContent='Установленные программы · данные Windows';}
   else {rows=(result.hits||[]).map(p=>({...p,id:p.path,bytes:p.size??null}));status.textContent=(result.status?.all?.building?'Индекс обновляется · ':'')+(q?'Результаты из индекса':'Содержимое папки');}
   render();
   if(!isApps&&!q&&scope){
    const ticket=++mapSeq;status.textContent='Папка открыта · получаю размеры…';
    host.programsScan(scope,refreshIndex).then(sizes=>{
     if(request!==seq||ticket!==mapSeq)return;
     partial=sizes.partial;source=sizes.source;rows=sizes.rows.map(p=>({...p,path:p.path,id:p.path}));status.textContent=sizes.partial?'Папка открыта · размеры частичные':'Папка открыта · размеры готовы';render();
    }).catch(error=>{if(request===seq)status.textContent='Папка открыта · размеры недоступны: '+error.message;});
   }
  }catch(error){if(request===seq){rows=[];render();status.textContent='Ошибка: '+error.message;}}
 }
 query.oninput=()=>{clearTimeout(timer);++seq;++mapSeq;timer=setTimeout(()=>load(),100);};query.onkeydown=e=>{if(e.key==='Enter'){clearTimeout(timer);load();}};
 mode.onchange=()=>{scope='';query.value='';rows=[];load();};sort.onchange=()=>{sortReverse=false;render();};kind.onchange=()=>load();
 root.addEventListener('keydown',event=>{
  if(event.key==='f'&&(event.ctrlKey||event.metaKey)){event.preventDefault();query.focus();query.select();}
  if(busy)return;
  if(event.key==='Escape'){if(query.value){query.value='';load();}else{selection=null;render();}}
  if(event.target.closest('.storage-table')&&['ArrowDown','ArrowUp','Delete'].includes(event.key)){event.preventDefault();if(event.key==='Delete'){if(selection){const action=inspector.querySelector('.danger');action?.focus();}return;}const buttons=[...body.querySelectorAll('button')],index=buttons.indexOf(event.target);const next=buttons[Math.max(0,Math.min(buttons.length-1,index+(event.key==='ArrowDown'?1:-1)))];next?.click();next?.focus();}
 });
 renderInspector();load();
 return {load,focus:()=>query.focus()};
}
