import {bytes,mapItems,parentFolder} from './file-workspace.mjs';
import {treemap} from './program-map.mjs';
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(label,fn,cls)=>{const b=node('button',label,cls);b.type='button';b.onclick=fn;return b;};
const date=n=>n?new Intl.DateTimeFormat('ru',{dateStyle:'short',timeStyle:'short'}).format(n):'—';
export function mountExplorer(root,host,{effect=async()=>{}}={}){
 let rowLimit=500,baseRows=[],pendingRefresh=false;
 let folder='',query='',rows=[],scopes=[],apps=false,history=[''],position=0,sequence=0,busy=false,showHidden=false,sort='name',descending=false,anchorId=null,timer,clipboardReady=false;
 const selected=new Set(),deleted=new Set();let visible=[];const treeCache=new Map();
 root.classList.add('explorer-body');
 const back=btn('←',()=>visit(history[position-1],false,--position)),forward=btn('→',()=>visit(history[position+1],false,++position)),up=btn('↑',()=>visit(parentFolder(folder))),reload=btn('↻',()=>load(true));
 back.title='Назад · Alt+←';forward.title='Вперёд · Alt+→';up.title='На уровень выше · Alt+↑';reload.title='Обновить · F5';
 const address=node('input');address.setAttribute('aria-label','Адрес папки');address.placeholder='Этот компьютер · введите путь';address.spellcheck=false;
 const search=node('input');search.type='search';search.placeholder='Поиск по индексу';search.setAttribute('aria-label','Быстрый поиск по индексу');
 const nav=node('div',null,'explorer-nav');nav.append(back,forward,up,reload,address,search);
 const commands=node('div',null,'explorer-commands'),actions={};
 const add=(id,label,fn,danger=false)=>{const b=btn(label,()=>perform(fn),danger?'danger':'');actions[id]=b;commands.append(b);};
 const sidebar=node('aside',null,'explorer-sidebar');sidebar.setAttribute('aria-label','Дерево папок');
 const table=node('table',null,'explorer-table'),head=node('thead'),headRow=node('tr');
 const selectAll=node('input');selectAll.type='checkbox';selectAll.title='Выбрать всё';selectAll.setAttribute('aria-label','Выбрать все объекты');const checkHead=node('th');checkHead.append(selectAll);headRow.append(checkHead);
 const columns=[['name','Имя'],['time','Дата изменения'],['type','Тип'],['bytes','Размер']];
 for(const [key,label]of columns){const th=node('th');th.dataset.sort=key;th.append(btn(label,()=>{descending=sort===key?!descending:key==='bytes';sort=key;render();}));headRow.append(th);}head.append(headRow);const body=node('tbody');table.append(head,body);
 const list=node('div',null,'explorer-list');list.tabIndex=0;list.setAttribute('aria-label','Содержимое папки');list.append(table);
 const empty=node('p',null,'explorer-empty'),more=btn('Показать ещё 500',()=>{rowLimit+=500;render();});more.classList.add('explorer-more');list.append(empty,more);
 const mapPane=node('section',null,'explorer-map-pane'),mapHeader=node('div',null,'explorer-map-header'),map=node('div',null,'explorer-map'),legend=node('div',null,'explorer-map-legend');
 mapHeader.append(node('span','КАРТА МЕСТА'),node('span','Размеры файлов и папок · щелчок выбирает объект'));mapPane.append(mapHeader,map,legend);
 const main=node('section',null,'explorer-main');main.append(list,mapPane);const content=node('div',null,'explorer-content');content.append(sidebar,main);
 const status=node('footer',null,'explorer-status');status.setAttribute('role','status');const context=node('div',null,'explorer-context');context.hidden=true;context.setAttribute('role','menu');
 root.append(nav,commands,content,status,context);
 const selectedRows=()=>visible.filter(row=>selected.has(row.id));
 async function perform(fn){if(busy)return;let failed=false;busy=true;updateActions();status.textContent='Выполняю операцию…';try{await fn();}catch(error){failed=true;status.textContent='Ошибка: '+error.message;}finally{busy=false;updateActions();if(status.textContent==='Выполняю операцию…')status.textContent=`${visible.length} объектов · Выделено: ${selected.size}`;if(pendingRefresh){pendingRefresh=false;if(!failed)load();}}}
 const call=async request=>{const result=await host.action(request);if(!result?.ok){if(result?.cancelled)return null;throw Error((result?.error||'Операция не выполнена')+(result?.completed?.length?' · Часть объектов уже обработана: '+result.completed.length:''));}return result;};
 async function askName(title,value='',type='text'){
  return new Promise(resolve=>{const dialog=node('dialog',null,'explorer-dialog'),form=node('form'),label=node('label',title),input=node('input');input.type=type;input.value=value;input.required=true;input.setAttribute('aria-label',title);label.append(input);const controls=node('div'),cancel=btn('Отмена',()=>dialog.close()),ok=node('button','Сохранить');ok.type='submit';controls.append(cancel,ok);form.append(label,controls);dialog.append(form);document.body.append(dialog);form.onsubmit=e=>{e.preventDefault();const name=input.value;if(!name.trim())return;dialog.returnValue=name;dialog.close(name);};dialog.addEventListener('close',()=>{const value=dialog.returnValue;dialog.remove();resolve(value||null);},{once:true});dialog.showModal();input.focus();input.select();});
 }
 const archivePasswords=new Map();
 async function archiveCall(request){let password=archivePasswords.get(request.files[0]);for(let attempt=0;attempt<2;attempt++){try{const result=await call({...request,password});if(password&&result)archivePasswords.set(request.files[0],password);return result;}catch(error){if(attempt||!/password|encrypted|парол|зашифр/i.test(error.message))throw error;password=await askName('Пароль архива','','password');if(!password)return null;}}}
 const files=()=>selectedRows().map(row=>row.path);
 async function previewSelected(){const row=selectedRows()[0];if(!row||apps)return;const result=await host.preview(row.path);if(result?.ok===false)throw Error(result.error||'Предпросмотр недоступен.');}
 const isArchive=row=>row&&!row.dir&&/\.(zip|7z|rar|tar|tgz|gz|bz2|xz|iso|cab)$/i.test(row.path||'');
 async function showArchive(row=selectedRows()[0]){
  if(!isArchive(row))return;const data=await archiveCall({action:'archive-list',files:[row.path]});if(!data)return;
  const dialog=node('dialog',null,'explorer-dialog archive-dialog'),title=node('h3',data.name),meta=node('p',`${data.engine} · ${data.entries.length} объектов · ${bytes(data.bytes)}`),filter=node('input'),crumb=node('b'),items=node('div',null,'archive-list'),tools=node('div',null,'archive-toolbar');let prefix='',picked=new Set();filter.type='search';filter.placeholder='Поиск внутри архива';filter.setAttribute('aria-label',filter.placeholder);
  const extract=members=>perform(async()=>{const result=await archiveCall({action:'archive-extract',files:[row.path],folder:folder||undefined,members});if(result){status.textContent='Распаковано: '+result.path;await load(true);}});
  const preview=entry=>perform(async()=>{await archiveCall({action:'archive-preview',files:[row.path],member:entry.name});});
  tools.append(btn('↑ Назад',()=>{prefix=prefix.replace(/[^/]+\/$/,'');picked.clear();draw();}),btn('Извлечь всё',()=>extract()),btn('Извлечь выделенное',()=>{if(picked.size)extract([...picked]);}),btn('Закрыть',()=>dialog.close()));
  function draw(){crumb.textContent=prefix||'Корень архива';items.replaceChildren();const query=filter.value.trim().toLocaleLowerCase(),seen=new Set();let count=0;
   for(const entry of data.entries){if(query?!entry.name.toLocaleLowerCase().includes(query):!entry.name.startsWith(prefix))continue;const rest=query?entry.name:entry.name.slice(prefix.length);if(!rest)continue;const folderName=!query&&rest.includes('/')?rest.split('/')[0]:null;const key=folderName?prefix+folderName+'/':entry.name;if(seen.has(key))continue;seen.add(key);if(++count>1500)break;
    const dir=Boolean(folderName||entry.dir),line=node('div',null,'archive-entry'),check=node('input');check.type='checkbox';check.checked=picked.has(entry.name);check.disabled=Boolean(folderName);check.setAttribute('aria-label','Выбрать '+entry.name);check.onchange=()=>{check.checked?picked.add(entry.name):picked.delete(entry.name);};const open=btn((dir?'▰ ':'▤ ')+(folderName||rest),()=>{if(dir){prefix=key.replace(/\/?$/,'/');picked.clear();draw();}else preview(entry);});line.append(check,open,node('small',dir?'Папка':bytes(entry.bytes)));items.append(line);
   }if(!count)items.append(node('p','Пусто.'));if(count>1500)items.append(node('p','Первые 1500 объектов. Уточните поиск или откройте папку.'));
  }
  filter.oninput=draw;dialog.append(title,meta,tools,crumb,filter,items);dialog.onclose=()=>dialog.remove();document.body.append(dialog);draw();dialog.showModal();
 }
 async function pack(format){const result=await call({action:'archive-create',files:files(),folder,format,name:selectedRows().length===1?selectedRows()[0].name:'Архив'});if(result){await load(true);status.textContent='Создан архив: '+result.path;}}
 async function openSelected(){const row=selectedRows()[0];if(!row)return;if(apps)return trash();if(row.drive||row.dir)return visit(row.path,true,position,true);if(isArchive(row))return showArchive(row);await call({action:'open',files:[row.path]});}
 async function clipboard(move){const result=await call({action:'clipboard',files:files(),move});if(result){clipboardReady=true;status.textContent=`${result.count} объектов: ${move?'вырезано':'скопировано'}. Откройте папку назначения и вставьте.`;}}
 async function paste(){const result=await call({action:'paste',folder});if(result){await load(true);selected.clear();for(const file of result.completed||[])selected.add(file);paintSelection();}}
 async function rename(){const row=selectedRows()[0];if(!row)return;const name=await askName('Новое имя',row.name);if(name){const result=await call({action:'rename',files:[row.path],name});treeCache.clear();await load(true);if(result){selected.clear();selected.add(result.path);paintSelection();}}}
 async function create(type){const name=await askName(type==='folder'?'Новая папка':'Новый файл',type==='folder'?'Новая папка':'Новый файл.txt');if(name){const result=await call({action:'create',folder,name,type});treeCache.clear();await load(true);if(result){selected.clear();selected.add(result.path);paintSelection();}}}
 async function trash(){
  const chosen=selectedRows();if(!chosen.length)return;
  if(apps){if(chosen.length!==1)return;const result=await host.programsRemove(chosen[0].id);if(result.cancelled)return;if(!result.removed)throw Error(result.error||'Удаление программы не подтверждено.');}
  else {const result=await call({action:'trash',files:chosen.map(row=>row.path)});if(!result)return;}
  try{await effect(body.querySelector('tr.selected')||list,{remove:true});}catch{}
  for(const row of chosen)deleted.add(row.path);treeCache.clear();await load(true);status.textContent=apps?'Программа удалена.':'Выбранные объекты перемещены в корзину.';
 }
 async function properties(){const row=selectedRows()[0];if(!row)return;if(apps){await host.programsFolder(row.id);return;}const result=await call({action:'properties',files:[row.path]});if(!result)return;const p=result.properties,dialog=node('dialog',null,'explorer-dialog');dialog.append(node('h3',p.name),node('p',p.path),node('p',(p.dir?'Папка':'Файл')+' · '+bytes(p.bytes)),node('p','Создан: '+date(p.created)),node('p','Изменён: '+date(p.modified)),btn('Закрыть',()=>dialog.close()));dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}
 add('open','Открыть',openSelected);add('preview','Просмотр · Пробел',previewSelected);add('copy','Копировать',()=>clipboard(false));add('cut','Вырезать',()=>clipboard(true));add('paste','Вставить',paste);add('rename','Переименовать',rename);add('new-folder','＋ Папка',()=>create('folder'));add('new-file','＋ Файл',()=>create('file'));add('trash','В корзину',trash,true);add('properties','Свойства',properties);add('reveal','В проводнике',()=>call({action:'reveal',files:[selectedRows()[0]?.path]}));
 add('archive','Архив',()=>showArchive());add('extract','Распаковать',async()=>{const result=await archiveCall({action:'archive-extract',files:files(),folder});if(result){await load(true);status.textContent='Распаковано: '+result.path;}});add('zip','В ZIP',()=>pack('zip'));add('7z','В 7z',()=>pack('7z'));
 const hidden=btn('Скрытые',()=>{showHidden=!showHidden;hidden.setAttribute('aria-pressed',String(showHidden));load();});hidden.setAttribute('aria-pressed','false');
 const mapToggle=btn('Карта',()=>{mapPane.hidden=!mapPane.hidden;mapToggle.setAttribute('aria-pressed',String(!mapPane.hidden));});mapToggle.setAttribute('aria-pressed','true');commands.append(hidden,mapToggle);
 function updateActions(){
  const count=selected.size,real=Boolean(folder)&&!apps;actions.trash.textContent=apps?'Удалить программу':'В корзину';
  actions.open.textContent=apps?'Удалить программу':'Открыть';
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
 function paintSelection(){for(const row of body.children){const chosen=selected.has(row.dataset.id);row.classList.toggle('selected',chosen);row.setAttribute('aria-selected',String(chosen));row.querySelector('input').checked=chosen;}for(const tile of map.children)tile.classList.toggle('selected',selected.has(tile.dataset.id));updateActions();status.textContent=`${visible.length} объектов · Выделено: ${selected.size}`;}
 function render(){
  visible=rows.filter(row=>!deleted.has(row.path));visible.sort((a,b)=>{const folders=Number(b.dir||b.drive||false)-Number(a.dir||a.drive||false);if(folders)return folders;const v=sort==='bytes'||sort==='time'?(a[sort]??-1)-(b[sort]??-1):String(a[sort]||'').localeCompare(String(b[sort]||''),'ru',{numeric:true});return descending?-v:v;});
  for(const id of selected)if(!visible.some(row=>row.id===id))selected.delete(id);
  address.value=apps?'Установленные программы':folder;search.placeholder=folder?'Поиск по индексу в этой папке':'Поиск по индексу на компьютере';
  for(const th of headRow.querySelectorAll('[data-sort]'))th.setAttribute('aria-sort',th.dataset.sort===sort?(descending?'descending':'ascending'):'none');
  headRow.children[2].querySelector('button').textContent=apps?'Версия':'Дата изменения';headRow.children[3].querySelector('button').textContent=apps?'Издатель':'Тип';
  body.replaceChildren();empty.hidden=visible.length>0;empty.textContent=query?'Ничего не найдено.':'Папка пуста.';
  const batch=visible.slice(0,rowLimit);more.hidden=batch.length>=visible.length;for(const [index,row]of batch.entries()){
   const tr=node('tr');tr.dataset.id=row.id;tr.tabIndex=0;tr.draggable=!row.drive&&!apps;tr.setAttribute('aria-selected','false');
   const check=node('input');check.type='checkbox';check.setAttribute('aria-label','Выбрать '+row.name);const checkCell=node('td');checkCell.append(check);check.onclick=event=>{event.stopPropagation();selection(row,{ctrlKey:true},index);};
   const name=node('td',null,'explorer-name'),icon=node('span',row.drive?'▣':row.dir?'▰':apps?'◈':'▤','explorer-file-icon');name.append(icon,node('span',row.name));name.title=row.path||row.name;
   tr.append(checkCell,name,node('td',apps?(row.version||'—'):date(row.time)),node('td',apps?(row.publisher||'—'):(row.type||'Файл')),node('td',(row.partial&&row.bytes?'≥ ':'')+bytes(row.bytes)));
   tr.onclick=e=>selection(row,e,index);tr.ondblclick=()=>{selection(row,{},index);perform(openSelected);};tr.oncontextmenu=e=>{e.preventDefault();if(!selected.has(row.id))selection(row,{},index);showContext(e.clientX,e.clientY);};
   tr.ondragstart=e=>{if(!selected.has(row.id))selection(row,{},index);e.dataTransfer.setData('application/x-capri-files',JSON.stringify(files()));e.dataTransfer.effectAllowed='copyMove';};
   if(row.dir||row.drive){tr.ondragover=e=>{if(apps)return;e.preventDefault();tr.classList.add('drop-target');e.dataTransfer.dropEffect=e.ctrlKey?'copy':'move';};tr.ondragleave=()=>tr.classList.remove('drop-target');tr.ondrop=e=>{e.preventDefault();e.stopPropagation();tr.classList.remove('drop-target');drop(e,row.path);};}
   body.append(tr);
  }
  paintSelection();if(visible.length>batch.length)status.textContent+=` · Показано ${batch.length}; ниже доступна следующая часть списка`;
  renderMap();
 }
 function renderMap(){map.replaceChildren();legend.replaceChildren();const items=mapItems(visible);for(const [index,box]of treemap(items,0,0,100,20).entries()){
  const row=box.item,choose=()=>{if(row.group){const dialog=node('dialog',null,'explorer-dialog');dialog.append(node('h3',row.name));if(row.children.length>500)dialog.append(node('p','Первые 500 объектов. Полный список доступен в таблице и через поиск.'));for(const child of row.children.slice(0,500))dialog.append(btn(child.name+' · '+bytes(child.bytes),()=>{selection(child,{},visible.indexOf(child));dialog.close();body.querySelector('tr.selected')?.scrollIntoView({block:'nearest'});}));dialog.append(btn('Закрыть',()=>dialog.close()));dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}else{selection(row,{},visible.indexOf(row));body.querySelector('tr.selected')?.scrollIntoView({block:'nearest'});}};
  const tile=btn('',choose,'explorer-tile');tile.dataset.id=row.id;if(row.dir&&!row.group)tile.ondblclick=()=>visit(row.path);tile.title=row.name+' · '+bytes(row.bytes);tile.setAttribute('aria-label',tile.title);tile.style.cssText=`left:${box.x}%;top:${box.y/20*100}%;width:${box.w}%;height:${box.h/20*100}%;--tile:hsl(${340+index*23} 34% ${27+index%3*4}%)`;tile.append(node('strong',row.name),node('small',bytes(row.bytes)));map.append(tile);legend.append(btn(row.name+' · '+bytes(row.bytes),choose));
  }
  if(!items.length)map.append(node('p',query?'Карта появится для объектов с известным размером.':'Размеры папок загружаются отдельно от списка.'));
 }
 function renderTree(){
  sidebar.replaceChildren(node('h3','БЫСТРЫЙ ДОСТУП'));sidebar.append(btn('▣ Этот компьютер',()=>visit('')),btn('◈ Программы',()=>visit('@apps')));
  for(const scope of scopes.filter(s=>s.id)){
   const branch=node('details'),summary=node('summary',({desktop:'Рабочий стол',downloads:'Загрузки',documents:'Документы'}[scope.name])||scope.label||scope.id),children=node('div',null,'explorer-tree-children');branch.append(summary,children);
   summary.onclick=()=>visit(scope.id);
   children.append(btn('Открыть',()=>visit(scope.id)));
   branch.ontoggle=async()=>{if(!branch.open||branch.dataset.loaded)return;branch.dataset.loaded='1';try{const result=treeCache.get(scope.id)||await host.list(scope.id,{hidden:showHidden});treeCache.set(scope.id,result);for(const row of result.rows.filter(r=>r.dir).slice(0,100))children.append(treeBranch(row));}catch(error){children.append(node('small',error.message));}};
   sidebar.append(branch);
  }
 }
 function treeBranch(row){const branch=node('details'),summary=node('summary',row.name),children=node('div',null,'explorer-tree-children');branch.append(summary,children);summary.onclick=()=>visit(row.path);branch.ontoggle=async()=>{if(!branch.open||branch.dataset.loaded)return;branch.dataset.loaded='1';try{const result=treeCache.get(row.path)||await host.list(row.path,{hidden:showHidden});treeCache.set(row.path,result);for(const child of result.rows.filter(r=>r.dir).slice(0,100))children.append(treeBranch(child));}catch{}};return branch;}
 async function visit(target,record=true,index=position,force=false){
  if(target==null||busy&&!force)return;apps=target==='@apps';folder=apps?'':target;if(!folder)host.window?.('unwatch');baseRows=[];query='';search.value='';selected.clear();anchorId=null;if(record){history.splice(position+1);history.push(target);position=history.length-1;}else position=index;
  await load();
 }
 async function load(refresh=false){
  const ticket=++sequence;rowLimit=500;context.hidden=true;status.textContent=query?'Поиск по индексу…':'Открываю папку…';updateActions();
  try{
   if(!scopes.length){const result=await host.indexSearch('','');if(ticket!==sequence)return;scopes=result.scopes||[];renderTree();}
   let result;
   if(apps){result=await host.programsList();if(ticket!==sequence)return;rows=result.map(row=>({...row,path:row.id,type:'Программа'})).filter(row=>!query||(row.name+' '+(row.publisher||'')).toLowerCase().includes(query.toLowerCase()));}
   else if(query){const result=await host.indexSearch(query,folder,false,{includeDirs:true});if(ticket!==sequence)return;rows=(result.hits||[]).map(row=>({...row,id:row.path,bytes:row.size??null}));const paths=new Set(rows.map(r=>r.path.toLowerCase()));rows.push(...baseRows.filter(r=>r.dir&&!paths.has(r.path.toLowerCase())&&query.toLowerCase().split(/\s+/).every(term=>r.name.toLowerCase().includes(term))));}
   else if(folder){result=await host.list(folder,{hidden:showHidden,watch:true});if(ticket!==sequence)return;rows=result.rows;baseRows=result.rows;}
   else rows=scopes.filter(s=>s.name==='drive').map(s=>({id:s.id,path:s.id,name:s.label||s.id,dir:true,drive:true,type:'Локальный диск',bytes:null}));
   if(ticket!==sequence)return;render();
   if(folder&&!query&&!apps)host.programsScan(folder,refresh).then(result=>{if(ticket!==sequence)return;const sizes=new Map(result.rows.map(row=>[row.path.toLowerCase(),row]));rows=rows.map(row=>{const size=sizes.get(row.path.toLowerCase());return size?{...row,bytes:size.bytes,partial:size.partial}:row;});render();status.textContent+=result.partial?' · Размеры частичные':' · Размеры готовы';}).catch(error=>{if(ticket===sequence)status.textContent+=' · Размеры недоступны: '+error.message;});
  }catch(error){if(ticket===sequence){rows=[];render();status.textContent='Ошибка: '+error.message;}}
 }
 function showContext(x,y){context.replaceChildren();for(const [id,b]of Object.entries(actions)){if(b.disabled||b.hidden)continue;const copy=btn(b.textContent,()=>{context.hidden=true;b.click();});copy.setAttribute('role','menuitem');context.append(copy);}context.hidden=false;context.style.left=Math.min(x,innerWidth-220)+'px';context.style.top=Math.max(8,Math.min(y,innerHeight-context.offsetHeight-12))+'px';context.querySelector('button')?.focus();}
 context.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const buttons=[...context.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);buttons[(index+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length]?.focus();}if(e.key==='Escape')context.hidden=true;};
 document.addEventListener('pointerdown',e=>{if(!context.contains(e.target))context.hidden=true;});
 async function drop(event,destination){const internal=event.dataTransfer.getData('application/x-capri-files');let files=[];try{files=internal?JSON.parse(internal):[...event.dataTransfer.files].map(file=>host.pathForFile(file)).filter(Boolean);}catch{}if(!files.length)return;await perform(async()=>{await call({action:'transfer',files,folder:destination,move:Boolean(internal&&!event.ctrlKey)});treeCache.clear();await load(true);});}
 list.ondragover=e=>{if(folder&&!apps){e.preventDefault();e.dataTransfer.dropEffect=e.ctrlKey?'copy':'move';}};list.ondrop=e=>{e.preventDefault();if(folder&&!apps)drop(e,folder);};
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
