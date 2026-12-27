import { tr as translateUi, localizePage } from './tool-ui-i18n.mjs';
localizePage();
import {bytes,mapItems,parentFolder} from './file-workspace.mjs';
import {treemap} from './program-map.mjs';
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(label,fn,cls)=>{const b=node('button',label,cls);b.type='button';b.onclick=fn;return b;};
const svgIcon=(markup,size=17,strokeWidth=2.2,cls='')=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width',String(size));svg.setAttribute('height',String(size));svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width',String(strokeWidth));svg.setAttribute('stroke-linecap','square');svg.setAttribute('stroke-linejoin','miter');svg.setAttribute('aria-hidden','true');if(cls)svg.setAttribute('class',cls);svg.innerHTML=markup;return svg;};
const iconBtn=(markup,aria,title,fn)=>{const b=btn('',fn);b.setAttribute('aria-label',aria);b.title=title;b.append(svgIcon(markup,18,2));return b;};
const cmdBtn=(label,markup,fn,cls='')=>{const b=btn('',fn,cls);b.append(svgIcon(markup,16,1.9,'exp-cmd-ico'),node('span',label,'exp-cmd-label'));return b;};
const ACTION_ICONS={
 open:'<path d="M14 4h6v6M20 4 10 14M10 6H4v14h14v-6"/>',
 preview:'<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3"/>',
 copy:'<rect x="8" y="8" width="12" height="12"/><path d="M16 8V4H4v12h4"/>',
 cut:'<circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M8 16 18 5M16 16 6 5"/>',
 paste:'<rect x="6" y="5" width="12" height="15"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
 rename:'<path d="M4 20h4l11-11-4-4L4 16v4zM13 7l4 4"/>',
 'new-folder':'<path d="M3 6h7l2 2h9v11H3zM12 11v6M9 14h6"/>',
 'new-file':'<path d="M6 3h8l4 4v14H6zM12 11v6M9 14h6"/>',
 zip:'<rect x="4" y="4" width="16" height="16"/><path d="M10 4v4h4v4h-4v4h4v4"/>',
 '7z':'<rect x="4" y="4" width="16" height="16"/><path d="M10 4v4h4v4h-4v4h4v4"/>',
 archive:'<rect x="4" y="4" width="16" height="16"/><path d="M10 4v4h4v4h-4v4h4v4"/>',
 extract:'<path d="M12 15V4M7 9l5-5 5 5M4 17v3h16v-3"/>',
 properties:'<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h1"/>',
 reveal:'<path d="M3 6h7l2 2h9v11H3zM14 13h5m-2-2 2 2-2 2"/>',
 trash:'<path d="M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14M10 10v7M14 10v7"/>',
 hidden:'<path d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6Z"/><path d="M4 20 20 4"/>',
 map:'<rect x="3" y="4" width="18" height="16"/><path d="M12 4v16M12 12h9"/>'
};
const SCOPE_ICONS={
 pc:'<rect x="3" y="4" width="18" height="12"/><path d="M8 20h8M12 16v4"/>',
 apps:'<rect x="6" y="6" width="12" height="12"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
 desktop:'<rect x="3" y="4" width="18" height="13"/><path d="M7 20h10"/>',
 downloads:'<path d="M12 4v11M7 10l5 5 5-5M4 19h16"/>',
 documents:'<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h4"/>',
 drive:'<rect x="3" y="6" width="18" height="12"/><path d="M7 14h2M11 14h6"/>',
 folder:'<path d="M3 5h7l2 3h9v11H3z"/>'
};
function fileKind(row,isApps){
 if(row.drive)return {kind:'drive',markup:SCOPE_ICONS.drive};
 if(row.dir)return {kind:'dir',markup:SCOPE_ICONS.folder};
 if(isApps)return {kind:'app',markup:'<rect x="5" y="5" width="14" height="14"/><rect x="9" y="9" width="6" height="6"/>'};
 const ext=(row.name||'').split('.').pop().toLowerCase();
 if(/^(png|jpe?g|webp|gif|svg|bmp|ico)$/.test(ext))return {kind:'image',markup:'<rect x="3" y="4" width="18" height="16"/><path d="M4 17l5-5 4 4 3-3 4 4"/>'};
 if(/^(mp4|mkv|webm|avi|mov)$/.test(ext))return {kind:'video',markup:'<rect x="3" y="5" width="14" height="14"/><path d="M17 9l4-2v10l-4-2z"/>'};
 if(/^(mp3|wav|flac|ogg|m4a)$/.test(ext))return {kind:'audio',markup:'<path d="M9 17V6l10-2v11"/><rect x="5" y="15" width="4" height="4"/><rect x="15" y="13" width="4" height="4"/>'};
 if(/^(zip|7z|rar|tar|tgz|gz|bz2|xz|iso|cab)$/.test(ext))return {kind:'archive',markup:ACTION_ICONS.archive};
 if(/^(js|mjs|ts|tsx|jsx|json|html|css|py|rs|go|sh|ps1|md)$/.test(ext))return {kind:'code',markup:'<path d="M8 7l-4 5 4 5M16 7l4 5-4 5M14 5l-4 14"/>'};
 if(/^(pdf|txt|doc|docx|xls|xlsx|csv)$/.test(ext))return {kind:'doc',markup:'<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h4"/>'};
 return {kind:'file',markup:'<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>'};
}
const date=n=>n?new Intl.DateTimeFormat('ru',{dateStyle:'short',timeStyle:'short'}).format(n):'—';
export function mountExplorer(root,host,{effect=async()=>{}}={}){
 let rowLimit=500,baseRows=[],pendingRefresh=false;
 let folder='',query='',rows=[],scopes=[],apps=false,history=[''],position=0,sequence=0,busy=false,showHidden=false,sort='name',descending=false,anchorId=null,timer,clipboardReady=false;
 const selected=new Set(),deleted=new Set();let visible=[];const treeCache=new Map();
 root.classList.add('explorer-body');
 const back=iconBtn('<path d="M19 12H6M12 6l-6 6 6 6"/>',translateUi('Назад'),translateUi('Назад · Alt+←'),()=>visit(history[position-1],false,--position));
 const forward=iconBtn('<path d="M5 12h13M12 6l6 6-6 6"/>',translateUi('Вперёд'),translateUi('Вперёд · Alt+→'),()=>visit(history[position+1],false,++position));
 const up=iconBtn('<path d="M12 19V6M6 12l6-6 6 6"/>',translateUi('Вверх'),translateUi('На уровень выше · Alt+↑'),()=>visit(parentFolder(folder)));
 const reload=iconBtn('<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>',translateUi('Обновить'),translateUi('Обновить · F5'),()=>load(true));
 const address=node('input');address.setAttribute('aria-label',translateUi('Адрес папки'));address.placeholder=translateUi('Этот компьютер · введите путь');address.spellcheck=false;
 const search=node('input');search.type='search';search.placeholder=translateUi('Поиск по индексу');search.setAttribute('aria-label',translateUi('Быстрый поиск по индексу'));
 const nav=node('div',null,'explorer-nav');nav.append(back,forward,up,reload,address,search);
 const commands=node('div',null,'explorer-commands'),actions={};
 const add=(id,label,fn,cls='')=>{const b=cmdBtn(label,ACTION_ICONS[id]||ACTION_ICONS.open,()=>perform(fn),cls);actions[id]=b;commands.append(b);};
 const sidebar=node('aside',null,'explorer-sidebar');sidebar.setAttribute('aria-label',translateUi('Дерево папок'));
 const table=node('table',null,'explorer-table'),head=node('thead'),headRow=node('tr');
 const selectAll=node('input');selectAll.type='checkbox';selectAll.title=translateUi('Выбрать всё');selectAll.setAttribute('aria-label',translateUi('Выбрать все объекты'));const checkHead=node('th');checkHead.append(selectAll);headRow.append(checkHead);
 const columns=[['name',translateUi('Имя')],['time',translateUi('Изменён')],['type',translateUi('Тип')],['bytes',translateUi('Размер')]];
 for(const [key,label]of columns){const th=node('th');th.dataset.sort=key;th.append(btn(label,()=>{descending=sort===key?!descending:key==='bytes';sort=key;render();}));headRow.append(th);}head.append(headRow);const body=node('tbody');table.append(head,body);
 const list=node('div',null,'explorer-list');list.tabIndex=0;list.setAttribute('aria-label',translateUi('Содержимое папки'));list.append(table);
 const empty=node('p',null,'explorer-empty'),more=btn(translateUi('Показать ещё 500'),()=>{rowLimit+=500;render();});more.classList.add('explorer-more');list.append(empty,more);
 const mapPane=node('section',null,'explorer-map-pane'),mapHeader=node('div',null,'explorer-map-header'),map=node('div',null,'explorer-map'),legend=node('div',null,'explorer-map-legend');
 mapHeader.append(node('span',translateUi('КАРТА МЕСТА')),node('span',translateUi('Размеры файлов и папок · щелчок выбирает объект')));mapPane.append(mapHeader,map,legend);
 const main=node('section',null,'explorer-main');main.append(list,mapPane);const content=node('div',null,'explorer-content');content.append(sidebar,main);
 const status=node('footer',null,'explorer-status');status.setAttribute('role','status');const context=node('div',null,'explorer-context');context.hidden=true;context.setAttribute('role','menu');
 root.append(nav,commands,content,status,context);
 const selectedRows=()=>visible.filter(row=>selected.has(row.id));
 async function perform(fn){if(busy)return;let failed=false;busy=true;updateActions();status.textContent=translateUi('Выполняю операцию…');try{await fn();}catch(error){failed=true;status.textContent=translateUi('Ошибка: ')+error.message;}finally{busy=false;updateActions();if(status.textContent===translateUi('Выполняю операцию…'))status.textContent=`${visible.length} ${translateUi('объектов · Выделено: ')}${selected.size}`;if(pendingRefresh){pendingRefresh=false;if(!failed)load();}}}
 const call=async request=>{const result=await host.action(request);if(!result?.ok){if(result?.cancelled)return null;throw Error((result?.error||translateUi('Операция не выполнена'))+(result?.completed?.length?translateUi(' · Часть объектов уже обработана: ')+result.completed.length:''));}return result;};
 async function askName(title,value='',type='text'){
  return new Promise(resolve=>{const dialog=node('dialog',null,'explorer-dialog'),form=node('form'),label=node('label',title),input=node('input');input.type=type;input.value=value;input.required=true;input.setAttribute('aria-label',title);label.append(input);const controls=node('div'),cancel=btn(translateUi('Отмена'),()=>dialog.close()),ok=node('button',translateUi('Сохранить'));ok.type='submit';controls.append(cancel,ok);form.append(label,controls);dialog.append(form);document.body.append(dialog);form.onsubmit=e=>{e.preventDefault();const name=input.value;if(!name.trim())return;dialog.returnValue=name;dialog.close(name);};dialog.addEventListener('close',()=>{const value=dialog.returnValue;dialog.remove();resolve(value||null);},{once:true});dialog.showModal();input.focus();input.select();});
 }
 const archivePasswords=new Map();
 async function archiveCall(request){let password=archivePasswords.get(request.files[0]);for(let attempt=0;attempt<2;attempt++){try{const result=await call({...request,password});if(password&&result)archivePasswords.set(request.files[0],password);return result;}catch(error){if(attempt||!/password|encrypted|парол|зашифр/i.test(error.message))throw error;password=await askName(translateUi('Пароль архива'),'','password');if(!password)return null;}}}
 const files=()=>selectedRows().map(row=>row.path);
 async function previewSelected(){const row=selectedRows()[0];if(!row||apps)return;const result=await host.preview(row.path);if(result?.ok===false)throw Error(result.error||translateUi('Предпросмотр недоступен.'));}
 const isArchive=row=>row&&!row.dir&&/\.(zip|7z|rar|tar|tgz|gz|bz2|xz|iso|cab)$/i.test(row.path||'');
 async function showArchive(row=selectedRows()[0]){
  if(!isArchive(row))return;const data=await archiveCall({action:'archive-list',files:[row.path]});if(!data)return;
  const dialog=node('dialog',null,'explorer-dialog archive-dialog'),title=node('h3',data.name),meta=node('p',`${data.engine} · ${data.entries.length} ${translateUi('объектов')} · ${bytes(data.bytes)}`),filter=node('input'),crumb=node('b'),items=node('div',null,'archive-list'),tools=node('div',null,'archive-toolbar');let prefix='',picked=new Set();filter.type='search';filter.placeholder=translateUi('Поиск внутри архива');filter.setAttribute('aria-label',filter.placeholder);
  const extract=members=>perform(async()=>{const result=await archiveCall({action:'archive-extract',files:[row.path],folder:folder||undefined,members});if(result){status.textContent=translateUi('Распаковано: ')+result.path;await load(true);}});
  const preview=entry=>perform(async()=>{await archiveCall({action:'archive-preview',files:[row.path],member:entry.name});});
  tools.append(btn(translateUi('↑ Назад'),()=>{prefix=prefix.replace(/[^/]+\/$/,'');picked.clear();draw();}),btn(translateUi('Извлечь всё'),()=>extract()),btn(translateUi('Извлечь выделенное'),()=>{if(picked.size)extract([...picked]);}),btn(translateUi('Закрыть'),()=>dialog.close()));
  function draw(){crumb.textContent=prefix||translateUi('Корень архива');items.replaceChildren();const query=filter.value.trim().toLocaleLowerCase(),seen=new Set();let count=0;
   for(const entry of data.entries){if(query?!entry.name.toLocaleLowerCase().includes(query):!entry.name.startsWith(prefix))continue;const rest=query?entry.name:entry.name.slice(prefix.length);if(!rest)continue;const folderName=!query&&rest.includes('/')?rest.split('/')[0]:null;const key=folderName?prefix+folderName+'/':entry.name;if(seen.has(key))continue;seen.add(key);if(++count>1500)break;
    const dir=Boolean(folderName||entry.dir),line=node('div',null,'archive-entry'),check=node('input');check.type='checkbox';check.checked=picked.has(entry.name);check.disabled=Boolean(folderName);check.setAttribute('aria-label',translateUi('Выбрать ')+entry.name);check.onchange=()=>{check.checked?picked.add(entry.name):picked.delete(entry.name);};const open=btn((dir?'▰ ':'▤ ')+(folderName||rest),()=>{if(dir){prefix=key.replace(/\/?$/,'/');picked.clear();draw();}else preview(entry);});line.append(check,open,node('small',dir?translateUi('Папка'):bytes(entry.bytes)));items.append(line);
   }if(!count)items.append(node('p',translateUi('Пусто.')));if(count>1500)items.append(node('p',translateUi('Первые 1500 объектов. Уточните поиск или откройте папку.')));
  }
  filter.oninput=draw;dialog.append(title,meta,tools,crumb,filter,items);dialog.onclose=()=>dialog.remove();document.body.append(dialog);draw();dialog.showModal();
 }
 async function pack(format){const result=await call({action:'archive-create',files:files(),folder,format,name:selectedRows().length===1?selectedRows()[0].name:translateUi('Архив')});if(result){await load(true);status.textContent=translateUi('Создан архив: ')+result.path;}}
 async function openSelected(){const row=selectedRows()[0];if(!row)return;if(apps)return trash();if(row.drive||row.dir)return visit(row.path,true,position,true);if(isArchive(row))return showArchive(row);await call({action:'open',files:[row.path]});}
 async function clipboard(move){const result=await call({action:'clipboard',files:files(),move});if(result){clipboardReady=true;status.textContent=`${result.count} ${translateUi('объектов')}: ${move?translateUi('вырезано'):translateUi('скопировано')}. ${translateUi('Откройте папку назначения и вставьте.')}`;}}
 async function paste(){const result=await call({action:'paste',folder});if(result){await load(true);selected.clear();for(const file of result.completed||[])selected.add(file);paintSelection();}}
 async function rename(){const row=selectedRows()[0];if(!row)return;const name=await askName(translateUi('Новое имя'),row.name);if(name){const result=await call({action:'rename',files:[row.path],name});treeCache.clear();await load(true);if(result){selected.clear();selected.add(result.path);paintSelection();}}}
 async function create(type){const name=await askName(type==='folder'?translateUi('Новая папка'):translateUi('Новый файл'),type==='folder'?translateUi('Новая папка'):translateUi('Новый файл.txt'));if(name){const result=await call({action:'create',folder,name,type});treeCache.clear();await load(true);if(result){selected.clear();selected.add(result.path);paintSelection();}}}
 async function trash(){
  const chosen=selectedRows();if(!chosen.length)return;
  if(apps){if(chosen.length!==1)return;const result=await host.programsRemove(chosen[0].id);if(result.cancelled)return;if(!result.removed)throw Error(result.error||translateUi('Удаление программы не подтверждено.'));}
  else {const result=await call({action:'trash',files:chosen.map(row=>row.path)});if(!result)return;}
  try{await effect(body.querySelector('tr.selected')||list,{remove:true});}catch{}
  for(const row of chosen)deleted.add(row.path);treeCache.clear();await load(true);status.textContent=apps?translateUi('Программа удалена.'):translateUi('Выбранные объекты перемещены в корзину.');
 }
 async function properties(){const row=selectedRows()[0];if(!row)return;if(apps){await host.programsFolder(row.id);return;}const result=await call({action:'properties',files:[row.path]});if(!result)return;const p=result.properties,dialog=node('dialog',null,'explorer-dialog');dialog.append(node('h3',p.name),node('p',p.path),node('p',(p.dir?translateUi('Папка'):translateUi('Файл'))+' · '+bytes(p.bytes)),node('p',translateUi('Создан: ')+date(p.created)),node('p',translateUi('Изменён: ')+date(p.modified)),btn(translateUi('Закрыть'),()=>dialog.close()));dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}
 add('open',translateUi('Открыть'),openSelected);add('preview',translateUi('Просмотр'),previewSelected);actions.preview.title=translateUi('Просмотр · Пробел');add('copy',translateUi('Копировать'),()=>clipboard(false));add('cut',translateUi('Вырезать'),()=>clipboard(true));add('paste',translateUi('Вставить'),paste);add('rename',translateUi('Переименовать'),rename);add('new-folder',translateUi('+ Папка'),()=>create('folder'));add('zip',translateUi('В ZIP'),()=>pack('zip'));add('trash',translateUi('В корзину'),trash,'danger');
 add('new-file',translateUi('+ Файл'),()=>create('file'),'explorer-cmd-secondary');add('7z',translateUi('В 7z'),()=>pack('7z'),'explorer-cmd-secondary');add('archive',translateUi('Архив'),()=>showArchive(),'explorer-cmd-secondary explorer-cmd-archive');add('extract',translateUi('Распаковать'),async()=>{const result=await archiveCall({action:'archive-extract',files:files(),folder});if(result){await load(true);status.textContent=translateUi('Распаковано: ')+result.path;}},'explorer-cmd-secondary explorer-cmd-archive');add('properties',translateUi('Свойства'),properties,'explorer-cmd-secondary');add('reveal',translateUi('В проводнике'),()=>call({action:'reveal',files:[selectedRows()[0]?.path]}),'explorer-cmd-secondary');
 const hidden=cmdBtn(translateUi('Скрытые'),ACTION_ICONS.hidden,()=>{showHidden=!showHidden;hidden.setAttribute('aria-pressed',String(showHidden));load();},'explorer-cmd-right');hidden.setAttribute('aria-pressed','false');
 const mapToggle=cmdBtn(translateUi('Карта места'),ACTION_ICONS.map,()=>{mapPane.hidden=!mapPane.hidden;mapToggle.setAttribute('aria-pressed',String(!mapPane.hidden));});mapToggle.setAttribute('aria-pressed','true');commands.append(hidden,mapToggle);
 function updateActions(){
  const count=selected.size,real=Boolean(folder)&&!apps;actions.trash.querySelector('.exp-cmd-label').textContent=apps?translateUi('Удалить программу'):translateUi('В корзину');
  actions.open.querySelector('.exp-cmd-label').textContent=apps?translateUi('Удалить программу'):translateUi('Открыть');
  for(const [id,b]of Object.entries(actions))b.hidden=apps&&id!=='open';
  for(const id of ['archive','extract','zip','7z'])actions[id].hidden=apps;
  hidden.hidden=apps;mapToggle.hidden=apps;
  for(const [id,b]of Object.entries(actions))b.disabled=busy||(['new-folder','new-file','paste'].includes(id)?!real:id==='open'||id==='preview'||id==='rename'||id==='properties'||id==='reveal'?count!==1:count===0)||apps&&['copy','cut','rename','reveal','properties','preview'].includes(id);
  for(const id of ['copy','cut','rename','trash'])if(!apps&&selectedRows().some(r=>r.drive))actions[id].disabled=true;
  for(const id of ['archive','extract'])actions[id].disabled=busy||apps||count!==1||!isArchive(selectedRows()[0]);
  for(const id of ['zip','7z'])actions[id].disabled=busy||apps||count===0||selectedRows().some(r=>r.drive);
  back.disabled=busy||position<=0;forward.disabled=busy||position>=history.length-1;up.disabled=busy||!folder||apps;reload.disabled=busy;address.disabled=busy;search.disabled=busy;
  selectAll.checked=visible.length>0&&selected.size===visible.length;selectAll.indeterminate=selected.size>0&&selected.size<visible.length;
 }
 function selection(row,event={},index=0){
  const modifier=event.ctrlKey||event.metaKey;
  const anchor=visible.findIndex(item=>item.id===anchorId);
  if(event.shiftKey&&anchor>=0){
   if(!modifier)selected.clear();
   for(let i=Math.min(anchor,index);i<=Math.max(anchor,index);i++)selected.add(visible[i].id);
  }else if(modifier){
   if(selected.has(row.id))selected.delete(row.id);else selected.add(row.id);
   anchorId=row.id;
  }else{
   selected.clear();selected.add(row.id);anchorId=row.id;
  }
  paintSelection();
 }
 function paintSelection(){for(const row of body.children){const chosen=selected.has(row.dataset.id);row.classList.toggle('selected',chosen);row.setAttribute('aria-selected',String(chosen));row.querySelector('input').checked=chosen;}for(const tile of map.children)tile.classList.toggle('selected',selected.has(tile.dataset.id));updateActions();status.textContent=`${visible.length} ${translateUi('объектов · Выделено: ')}${selected.size}`;}
 function render(){
  visible=rows.filter(row=>!deleted.has(row.path));visible.sort((a,b)=>{const folders=Number(b.dir||b.drive||false)-Number(a.dir||a.drive||false);if(folders)return folders;const v=sort==='bytes'||sort==='time'?(a[sort]??-1)-(b[sort]??-1):String(a[sort]||'').localeCompare(String(b[sort]||''),'ru',{numeric:true});return descending?-v:v;});
  for(const id of selected)if(!visible.some(row=>row.id===id))selected.delete(id);
  address.value=apps?translateUi('Установленные программы'):folder;search.placeholder=folder?translateUi('Поиск по индексу в этой папке'):translateUi('Поиск по индексу на компьютере');
  for(const th of headRow.querySelectorAll('[data-sort]'))th.setAttribute('aria-sort',th.dataset.sort===sort?(descending?'descending':'ascending'):'none');
  headRow.children[2].querySelector('button').textContent=apps?translateUi('Версия'):translateUi('Изменён');headRow.children[3].querySelector('button').textContent=apps?translateUi('Издатель'):translateUi('Тип');
  body.replaceChildren();empty.hidden=visible.length>0;empty.textContent=query?translateUi('Ничего не найдено.'):translateUi('Папка пуста.');
  const batch=visible.slice(0,rowLimit);more.hidden=batch.length>=visible.length;for(const [index,row]of batch.entries()){
   const tr=node('tr');tr.dataset.id=row.id;tr.tabIndex=0;tr.draggable=!row.drive&&!apps;tr.setAttribute('aria-selected','false');
   const check=node('input');check.type='checkbox';check.setAttribute('aria-label',translateUi('Выбрать ')+row.name);const checkCell=node('td');checkCell.append(check);check.onclick=event=>{event.stopPropagation();selection(row,{ctrlKey:true},index);};
   const name=node('td',null,'explorer-name'),icon=node('span',null,'explorer-file-icon');
   const fk=fileKind(row,apps);icon.dataset.kind=fk.kind;icon.append(svgIcon(fk.markup,16,1.9));
   const cell=node('span',null,'exp-file-cell');cell.append(icon,node('span',row.name,'exp-file-label'));name.append(cell);name.title=row.path||row.name;
   tr.append(checkCell,name,node('td',apps?(row.version||'—'):date(row.time)),node('td',apps?(row.publisher||'—'):translateUi(row.type||'Файл')),node('td',(row.partial&&row.bytes?'≥ ':'')+bytes(row.bytes)));
   tr.onclick=e=>selection(row,e,index);tr.ondblclick=()=>{selection(row,{},index);perform(openSelected);};tr.oncontextmenu=e=>{e.preventDefault();if(!selected.has(row.id))selection(row,{},index);showContext(e.clientX,e.clientY);};
   tr.ondragstart=e=>{if(!selected.has(row.id))selection(row,{},index);e.dataTransfer.setData('application/x-capri-files',JSON.stringify(files()));e.dataTransfer.effectAllowed='copyMove';};
   if(row.dir||row.drive){tr.ondragover=e=>{if(apps)return;e.preventDefault();tr.classList.add('drop-target');e.dataTransfer.dropEffect=e.ctrlKey?'copy':'move';};tr.ondragleave=()=>tr.classList.remove('drop-target');tr.ondrop=e=>{e.preventDefault();e.stopPropagation();tr.classList.remove('drop-target');drop(e,row.path);};}
   body.append(tr);
  }
  paintSelection();if(visible.length>batch.length)status.textContent+=` · ${translateUi('Показано')} ${batch.length}; ${translateUi('ниже доступна следующая часть списка')}`;
  paintSidebarActive();
  renderMap();
 }
 function paintSidebarActive(){
  const norm=v=>(v||'').toLowerCase().replace(/[\\\/]+$/,'');
  const activeKey=apps?'@apps':norm(folder);
  for(const el of sidebar.querySelectorAll('[data-folder]')){
   const k=el.dataset.folder==='@apps'?'@apps':norm(el.dataset.folder);
   el.classList.toggle('active',k===activeKey);
  }
 }
 function renderMap(){map.replaceChildren();legend.replaceChildren();const items=mapItems(visible);for(const [index,box]of treemap(items,0,0,100,20).entries()){
  const row=box.item,choose=()=>{if(row.group){const dialog=node('dialog',null,'explorer-dialog');dialog.append(node('h3',row.name));if(row.children.length>500)dialog.append(node('p',translateUi('Первые 500 объектов. Полный список доступен в таблице и через поиск.')));for(const child of row.children.slice(0,500))dialog.append(btn(child.name+' · '+bytes(child.bytes),()=>{selection(child,{},visible.indexOf(child));dialog.close();body.querySelector('tr.selected')?.scrollIntoView({block:'nearest'});}));dialog.append(btn(translateUi('Закрыть'),()=>dialog.close()));dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}else{selection(row,{},visible.indexOf(row));body.querySelector('tr.selected')?.scrollIntoView({block:'nearest'});}};
  const tile=btn('',choose,'explorer-tile');tile.dataset.id=row.id;if(row.dir&&!row.group)tile.ondblclick=()=>visit(row.path);tile.title=row.name+' · '+bytes(row.bytes);tile.setAttribute('aria-label',tile.title);tile.style.cssText=`left:${box.x}%;top:${box.y/20*100}%;width:${box.w}%;height:${box.h/20*100}%;--tile:hsl(${340+index*23} 34% ${27+index%3*4}%)`;tile.append(node('strong',row.name),node('small',bytes(row.bytes)));map.append(tile);legend.append(btn(row.name+' · '+bytes(row.bytes),choose));
  }
  if(!items.length)map.append(node('p',query?translateUi('Карта появится для объектов с известным размером.'):translateUi('Размеры папок загружаются отдельно от списка.')));
 }
 function renderTree(){
  sidebar.replaceChildren(node('h3',translateUi('БЫСТРЫЙ ДОСТУП')));
  const navIco=k=>{const s=node('span',null,'exp-nav-ico');s.append(svgIcon(SCOPE_ICONS[k]||SCOPE_ICONS.folder,16,1.9));return s;};
  const pc=btn('',()=>visit(''));pc.dataset.folder='';pc.append(node('span','▣ ','explorer-sidebar-glyph'),navIco('pc'),node('span',translateUi('Этот компьютер'),'exp-nav-label'));
  const pr=btn('',()=>visit('@apps'));pr.dataset.folder='@apps';pr.append(node('span','◈ ','explorer-sidebar-glyph'),navIco('apps'),node('span',translateUi('Программы'),'exp-nav-label'));
  sidebar.append(pc,pr);
  for(const scope of scopes.filter(s=>s.id)){
   const branch=node('details'),summary=node('summary'),children=node('div',null,'explorer-tree-children');summary.dataset.folder=scope.id;summary.append(navIco(scope.name),node('span',({desktop:translateUi('Рабочий стол'),downloads:translateUi('Загрузки'),documents:translateUi('Документы')}[scope.name])||scope.label||scope.id,'exp-nav-label'));branch.append(summary,children);
   summary.onclick=()=>visit(scope.id);
   children.append(btn(translateUi('Открыть'),()=>visit(scope.id),'explorer-tree-open-btn'));
   branch.ontoggle=async()=>{if(!branch.open||branch.dataset.loaded)return;branch.dataset.loaded='1';try{const result=treeCache.get(scope.id)||await host.list(scope.id,{hidden:showHidden});treeCache.set(scope.id,result);for(const row of result.rows.filter(r=>r.dir).slice(0,100))children.append(treeBranch(row));paintSidebarActive();}catch(error){children.append(node('small',error.message));}};
   sidebar.append(branch);
  }
  paintSidebarActive();
 }
 function treeBranch(row){const branch=node('details'),summary=node('summary'),children=node('div',null,'explorer-tree-children'),ico=node('span',null,'exp-nav-ico');ico.append(svgIcon(SCOPE_ICONS.folder,15,1.9));summary.dataset.folder=row.path;summary.append(ico,node('span',row.name,'exp-nav-label'));branch.append(summary,children);summary.onclick=()=>visit(row.path);branch.ontoggle=async()=>{if(!branch.open||branch.dataset.loaded)return;branch.dataset.loaded='1';try{const result=treeCache.get(row.path)||await host.list(row.path,{hidden:showHidden});treeCache.set(row.path,result);for(const child of result.rows.filter(r=>r.dir).slice(0,100))children.append(treeBranch(child));paintSidebarActive();}catch{}};return branch;}
 async function visit(target,record=true,index=position,force=false){
  if(target==null||busy&&!force)return;apps=target==='@apps';folder=apps?'':target;if(!folder)host.window?.('unwatch');baseRows=[];query='';search.value='';selected.clear();anchorId=null;if(record){history.splice(position+1);history.push(target);position=history.length-1;}else position=index;
  await load();
 }
 async function load(refresh=false){
  const ticket=++sequence;rowLimit=500;context.hidden=true;status.textContent=query?translateUi('Поиск по индексу…'):translateUi('Открываю папку…');updateActions();
  try{
   if(!scopes.length){const result=await host.indexSearch('','');if(ticket!==sequence)return;scopes=result.scopes||[];renderTree();}
   let result;
   if(apps){result=await host.programsList();if(ticket!==sequence)return;rows=result.map(row=>({...row,path:row.id,type:translateUi('Программа')})).filter(row=>!query||(row.name+' '+(row.publisher||'')).toLowerCase().includes(query.toLowerCase()));}
   else if(query){const result=await host.indexSearch(query,folder,false,{includeDirs:true});if(ticket!==sequence)return;rows=(result.hits||[]).map(row=>({...row,id:row.path,bytes:row.size??null}));const paths=new Set(rows.map(r=>r.path.toLowerCase()));rows.push(...baseRows.filter(r=>r.dir&&!paths.has(r.path.toLowerCase())&&query.toLowerCase().split(/\s+/).every(term=>r.name.toLowerCase().includes(term))));}
   else if(folder){result=await host.list(folder,{hidden:showHidden,watch:true});if(ticket!==sequence)return;rows=result.rows;baseRows=result.rows;}
   else rows=scopes.filter(s=>s.name==='drive').map(s=>({id:s.id,path:s.id,name:s.label||s.id,dir:true,drive:true,type:translateUi('Локальный диск'),bytes:null}));
   if(ticket!==sequence)return;render();
   if(folder&&!query&&!apps)host.programsScan(folder,refresh).then(result=>{if(ticket!==sequence)return;const sizes=new Map(result.rows.map(row=>[row.path.toLowerCase(),row]));rows=rows.map(row=>{const size=sizes.get(row.path.toLowerCase());return size?{...row,bytes:size.bytes,partial:size.partial}:row;});render();status.textContent+=result.partial?translateUi(' · Размеры частичные'):translateUi(' · Размеры готовы');}).catch(error=>{if(ticket===sequence)status.textContent+=translateUi(' · Размеры недоступны: ')+error.message;});
  }catch(error){if(ticket===sequence){rows=[];render();status.textContent=translateUi('Ошибка: ')+error.message;}}
 }
 function showContext(x,y){context.replaceChildren();for(const [id,b]of Object.entries(actions)){if(b.disabled||b.hidden)continue;const copy=btn(b.textContent,()=>{context.hidden=true;b.click();});copy.setAttribute('role','menuitem');context.append(copy);}context.hidden=false;context.style.left=Math.min(x,innerWidth-220)+'px';context.style.top=Math.max(8,Math.min(y,innerHeight-context.offsetHeight-12))+'px';context.querySelector('button')?.focus();}
 context.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const buttons=[...context.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);buttons[(index+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length]?.focus();}if(e.key==='Escape')context.hidden=true;};
 document.addEventListener('pointerdown',e=>{if(!context.contains(e.target))context.hidden=true;});
 async function drop(event,destination){const internal=event.dataTransfer.getData('application/x-capri-files');let files=[];try{files=internal?JSON.parse(internal):[...event.dataTransfer.files].map(file=>host.pathForFile(file)).filter(Boolean);}catch{}if(!files.length)return;await perform(async()=>{await call({action:'transfer',files,folder:destination,move:Boolean(internal&&!event.ctrlKey)});treeCache.clear();await load(true);});}
 list.ondragover=e=>{if(folder&&!apps){e.preventDefault();e.dataTransfer.dropEffect=e.ctrlKey?'copy':'move';}};list.ondrop=e=>{e.preventDefault();if(folder&&!apps)drop(e,folder);};
 list.oncontextmenu=e=>{if(e.target.closest('tr')||!folder||apps)return;e.preventDefault();selected.clear();anchorId=null;paintSelection();showContext(e.clientX,e.clientY);};
 list.addEventListener('click',event=>{
  if(event.target.closest('tr, button')||event.ctrlKey||event.metaKey||event.shiftKey)return;
  selected.clear();anchorId=null;paintSelection();
 });
 selectAll.onchange=()=>{selected.clear();if(selectAll.checked)visible.forEach(row=>selected.add(row.id));paintSelection();};
 address.onkeydown=e=>{if(e.key==='Enter'){const value=address.value.trim().replace(/^"|"$/g,'');visit(value);}if(e.key==='Escape')address.value=folder;};
 search.oninput=()=>{query=search.value.trim();++sequence;clearTimeout(timer);timer=setTimeout(()=>load(),100);};search.onkeydown=e=>{if(e.key==='Enter'){clearTimeout(timer);load();}};
 root.addEventListener('keydown',event=>{
  if(event.target.closest('dialog'))return;const editing=event.target.matches('input:not([type=checkbox]),textarea');
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='l'){event.preventDefault();address.focus();address.select();return;}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='f'){event.preventDefault();search.focus();search.select();return;}
  if(event.altKey&&event.key==='ArrowLeft'){event.preventDefault();if(position>0)back.click();return;}if(event.altKey&&event.key==='ArrowRight'){event.preventDefault();if(position<history.length-1)forward.click();return;}if(event.altKey&&event.key==='ArrowUp'){event.preventDefault();up.click();return;}
  if(event.key==='F5'){event.preventDefault();reload.click();return;}if(editing||busy)return;
  const key=event.key.toLowerCase();if(event.ctrlKey||event.metaKey){const id={c:'copy',x:'cut',v:'paste'}[key];if(id){event.preventDefault();actions[id].click();return;}if(key==='a'){event.preventDefault();selectAll.checked=true;selectAll.onchange();return;}if(event.shiftKey&&key==='n'){event.preventDefault();actions['new-folder'].click();return;}}
  if(event.code==='Space'){
   event.preventDefault();
   const index=visible.findIndex(row=>row.id===event.target.closest('tr')?.dataset.id);
   if((event.ctrlKey||event.metaKey)&&index>=0)selection(visible[index],event,index);
   else actions.preview.click();
   return;
  }
  if(key==='f2'){event.preventDefault();actions.rename.click();}if(key==='delete'){event.preventDefault();actions.trash.click();}if(key==='enter'&&event.target.closest('.explorer-table')){event.preventDefault();actions.open.click();}
  if(['ArrowDown','ArrowUp'].includes(event.key)&&event.target.closest('.explorer-list')){
   event.preventDefault();
   const current=visible.findIndex(row=>row.id===event.target.closest('tr')?.dataset.id);
   const index=Math.max(0,Math.min(body.children.length-1,current+(event.key==='ArrowDown'?1:-1)));
   if(visible[index]){
    if(event.shiftKey||!(event.ctrlKey||event.metaKey))selection(visible[index],event,index);
    body.children[index]?.focus();
   }
  }
  if(event.key==='Escape'){context.hidden=true;selected.clear();anchorId=null;paintSelection();}
 });
 root.addEventListener('mousedown',event=>{
  if(event.button!==3&&event.button!==4)return;
  event.preventDefault();event.stopPropagation();
  const button=event.button===3?back:forward;
  if(!button.disabled)button.click();
 });
 root.addEventListener('auxclick',event=>{if(event.button===3||event.button===4)event.preventDefault();});
 host.onPreviewStep?.(direction=>{const index=visible.findIndex(row=>selected.has(row.id)),next=visible[index+direction];if(next&&!apps){selection(next,{},index+direction);perform(previewSelected);}});
 host.onRefresh?.(()=>{if(busy)pendingRefresh=true;else load();});
 load();return {load,visit,focus:()=>search.focus()};
}
