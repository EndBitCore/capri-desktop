import { tr } from './tool-ui-i18n.mjs';
'use strict';
// Explorer actions restored from backpack-window / backpack-popovers.
const explorerSelection = new Set();
const explorerCut = new Set();
const explorerExpanded = new Set();
let explorerAnchor = null;
let explorerUndo = null;
function explorerCardId(el) { return el?.dataset.chipId; }
function explorerFolderId(el) { return el?.dataset.folderId || null; }
function explorerSyncSelection() {
  if (explorerSelection.size || explorerCut.size) {
    const available = new Set(files.map(file => file.id));
    for (const id of explorerSelection) if (!available.has(id)) explorerSelection.delete(id);
    for (const id of explorerCut) if (!available.has(id)) explorerCut.delete(id);
  }
  document.querySelectorAll('.chip-card-wrap').forEach(el=>{
    const id = explorerCardId(el);
    const selected = explorerSelection.has(id);
    el.classList.toggle('is-cut', explorerCut.has(id));
    el.classList.toggle('is-selected',selected); el.setAttribute('aria-selected',selected); el.tabIndex=0;
  });
  if(!document.getElementById('explorerSelectionBar'))return;
  document.getElementById('explorerSelectionBar').hidden=!explorerSelection.size;
  document.getElementById('explorerSelectionCount').textContent=explorerSelection.size+tr(' выбрано');
}
function explorerIds(id) { return explorerSelection.has(id) ? [...explorerSelection] : [id]; }
function explorerAction(action,id,extra={}) { return vaultTry(async()=>{
  const ids = explorerIds(id);
  const result = await vaultAction(action, {id, ids, ...extra});
  if (result?.canceled) return;
  if (action === 'copy' || action === 'cut') {
    explorerCut.clear();
    if (action === 'cut') ids.forEach(itemId => explorerCut.add(itemId));
    showToast(action === 'cut' ? tr('Вырезано · Ctrl+V для вставки') : tr('Скопировано'));
  }
  if (['delete', 'desktop', 'moveToDirectory', 'moveToTab'].includes(action)) {
    ids.forEach(itemId => { explorerSelection.delete(itemId); explorerCut.delete(itemId); });
  }
  if (['desktop', 'moveToDirectory', 'moveToTab'].includes(action)) {
    showToast(tr('ПЕРЕМЕЩЕНО'));
    animateVaultNavigation(-4);
  }
  explorerSyncSelection();
}); }
function explorerEdit(title,value,save) {
  const dialog=document.getElementById('explorerEdit');
  dialog.querySelector('h2').textContent=title;
  const input=dialog.querySelector('input'); input.value=value;
  const error=dialog.querySelector('p');error.textContent='';
  dialog.querySelector('form').onsubmit=async e=>{
    e.preventDefault();if(!input.value.trim())return;
    try { await save(input.value.trim()); dialog.close(); } catch(e){error.textContent=e.message;}
  };
  dialog.showModal();input.focus();input.select();
}
let explorerMenuTrigger = null;
function explorerCloseMenu(restoreFocus = false) {
  const menu = document.getElementById('explorerMenu');
  explorerMenuTrigger?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) explorerMenuTrigger?.focus();
  explorerMenuTrigger = null;
  menu.hidden = true;
}
function explorerMenu(event, entries, trigger) {
  event.preventDefault();event.stopPropagation();
  const menu=document.getElementById('explorerMenu');menu.replaceChildren();
  explorerMenuTrigger?.setAttribute('aria-expanded', 'false');
  explorerMenuTrigger = trigger || null;
  explorerMenuTrigger?.setAttribute('aria-expanded', 'true');
  for (const [label, action, disabled, icon, checked] of entries) {
    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = Boolean(disabled);
    button.setAttribute('role', checked === undefined ? 'menuitem' : 'menuitemradio');
    if (checked !== undefined) button.setAttribute('aria-checked', String(checked));
    if (icon) {
      const marker = document.createElement('i');
      marker.dataset.lucide = icon;
      button.append(marker);
    }
    button.append(document.createTextNode(label));
    button.onclick = () => { explorerCloseMenu(true); action(); };
    menu.append(button);
  }
  lucide.createIcons();
  menu.hidden=false;
  const bounds = trigger?.getBoundingClientRect();
  const x = bounds ? bounds.right - menu.offsetWidth : event.clientX;
  const y = bounds ? bounds.bottom + 5 : event.clientY;
  menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 12)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 12)) + 'px';
  (menu.querySelector('[aria-checked=true]') || menu.querySelector('button:not(:disabled)'))?.focus();
}
function explorerMoveMenu(event,id,folder=false) {
  explorerMenu(event,[[folder?tr('В корень'):tr('Выберите папку'),()=>folder&&vaultTry(()=>vaultAction('moveTab',{id,parentId:null})),!folder],...folders.filter(f=>f.id!==id).map(f=>[f.name,()=>folder?vaultTry(()=>vaultAction('moveTab',{id,parentId:f.id})):explorerAction('moveToTab',id,{tabId:f.id})])]);
}
function explorerFolderMenu(e,id) {
 const folder=folders.find(f=>f.id===id);
 explorerMenu(e,[[tr('Открыть папку'),()=>navigateToFolder(id)],[tr('Показать в Проводнике'),()=>vaultTry(()=>vaultAction('folder',{tabId:id}))],[tr('Переименовать'),()=>explorerEdit(tr('Переименовать папку'),folder.name,name=>vaultAction('renameTab',{id,name}))],[tr('Удалить папку · файлы перейдут в основную'),()=>vaultTry(()=>vaultAction('deleteTab',{id})),folders.length<=1]]);
}
function explorerItemMenu(e,id) {
 const file=files.find(f=>f.id===id);
 explorerMenu(e,[[tr('В чат'),()=>explorerAction('take',id)],[tr('Просмотр'),()=>openChipPreview(id)],[tr('Открыть'),()=>explorerAction('open',id)],[tr('Вырезать'),()=>explorerAction('cut',id)],[tr('Переименовать'),()=>explorerEdit(tr('Переименовать файл'),file.name,name=>vaultAction('rename',{id,name}))],[tr('Теги'),()=>explorerEdit(tr('Теги через запятую'),(file.tags||[]).join(', '),tags=>vaultAction('tags',{id,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)}))],[tr('Показать в Проводнике'),()=>explorerAction('reveal',id)],[tr('На рабочий стол'),()=>explorerAction('desktop',id)],[tr('Переместить в папку на диске…'),()=>explorerAction('moveToDirectory',id)],[tr('Перенести в папку хранилища…'),()=>explorerMoveMenu(e,id)], [file.pinned?tr('Открепить'):tr('Закрепить'),()=>explorerAction('pin',id)],[tr('Удалить'),()=>explorerAction('delete',id)]]);
}
renderSidebar=function() {
 const tree=document.getElementById('sidebarTree'); tree.replaceChildren();
 function row(folder,depth) {
  const line=document.createElement('div');line.className='explorer-folder'+(state.currentFolderId===folder.id?' is-current':'');line.style.paddingLeft=depth*14+'px';
  const children=folder.id?folders.filter(f=>f.parentId===folder.id):[];
  const expand=document.createElement('button');expand.className='explorer-expand';expand.textContent=children.length?(explorerExpanded.has(folder.id)?'▾':'▸'):'·';expand.disabled=!children.length;
  expand.onclick=()=>{explorerExpanded.has(folder.id)?explorerExpanded.delete(folder.id):explorerExpanded.add(folder.id);renderSidebar();};
  const pick=document.createElement('button');pick.className='explorer-folder-pick';const icon = document.createElement('i');
  icon.dataset.lucide = folder.id && state.currentFolderId === folder.id ? 'folder-open' : 'folder';
  const label = document.createElement('span');
  label.textContent = folder.name;
  pick.append(icon, label);
  pick.title=folder.name;pick.onclick=()=>navigateToFolder(folder.id);
  const count=document.createElement('small');count.textContent=folder.id?files.filter(f=>f.folderId===folder.id).length:files.length;
  if (folder.id) line.append(expand);
  line.append(pick, count);
  tree.append(line);
  line.dataset.folderId = folder.id || '';
  if (folder.id) {
    line.draggable = true;
    line.oncontextmenu = event => explorerFolderMenu(event, folder.id);
  }
  if(explorerExpanded.has(folder.id))children.forEach(f=>row(f,depth+1));
 }
 row({id:null,name:tr('Все папки')},0);
 folders.filter(f=>!f.parentId||!folders.some(p=>p.id===f.parentId)).forEach(f=>row(f,0));
 lucide.createIcons();
};
navUp=function(){navigateToFolder(folders.find(f=>f.id===state.currentFolderId)?.parentId||null);};
const explorerOldRender=renderVault;
renderVault=function(){explorerOldRender();explorerSyncSelection();};
window.addEventListener('DOMContentLoaded',()=>{
 document.body.insertAdjacentHTML('beforeend',`<div id="explorerMenu" class="explorer-menu" role="menu" hidden></div><dialog id="explorerEdit" class="explorer-edit"><form><h2></h2><input required maxlength="240" aria-label="${tr('Значение')}"><p role="alert"></p><div><button type="button" onclick="this.closest('dialog').close()">${tr('Отмена')}</button><button type="submit">${tr('Сохранить')}</button></div></form></dialog><div id="explorerSelectionBar" hidden><span id="explorerSelectionCount"></span><button data-selection="moveToTab">${tr('Перенести…')}</button><button data-selection="cut">${tr('Вырезать')}</button><button data-selection="delete">${tr('Удалить')}</button><button data-selection="clear">${tr('Снять')}</button></div>`);
 document.querySelectorAll('[data-selection]').forEach(b=>b.onclick=()=>{if(b.dataset.selection==='clear'){explorerSelection.clear();explorerSyncSelection();}else explorerAction(b.dataset.selection,[...explorerSelection][0]);});
 document.addEventListener('click',e=>{if(!e.target.closest?.('#explorerMenu,#btnVaultTools,#btnVaultSort'))explorerCloseMenu();});
 document.addEventListener('contextmenu',e=>{
  const card=e.target.closest?.('.chip-card-wrap');if(card){explorerItemMenu(e,explorerCardId(card));return;}
  const folder=e.target.closest?.('.folder-cartridge-wrap');if(folder){explorerFolderMenu(e,explorerFolderId(folder));return;}
  if(e.target.closest?.('main,#sidebarTree'))explorerMenu(e,[[tr('Вставить'),quickPasteChip],[tr('Перенести файлы с диска…'),()=>vaultTry(async()=>{const paths=await vaultHost.pickFiles();if(paths?.length)await vaultImportFiles(paths,state.currentFolderId||folders[0]?.id);})],[tr('Новая папка'),()=>openModal('newFolderModal')],[tr('Открыть хранилище в Проводнике'),()=>vaultTry(()=>vaultAction('folder',{all:true}))]]);
 });
 document.addEventListener('click',e=>{
  const card = e.target.closest?.('.chip-card-wrap');
  if (!card) {
    if (e.target.closest?.('main') && !e.target.closest?.('button,input,select,textarea,.folder-cartridge-wrap')) {
      explorerSelection.clear();
      explorerAnchor = null;
      explorerSyncSelection();
    }
    return;
  }
  e.stopImmediatePropagation();const id=explorerCardId(card);
  if (e.target.closest?.('.vault-file-export')) {
    explorerAction('moveToDirectory', id);
    return;
  }
  if(e.shiftKey&&explorerAnchor){const ids=[...document.querySelectorAll('.chip-card-wrap')].map(explorerCardId);const a=ids.indexOf(explorerAnchor),b=ids.indexOf(id);ids.slice(Math.min(a,b),Math.max(a,b)+1).forEach(id=>explorerSelection.add(id));}
  else if(e.ctrlKey||e.metaKey){explorerSelection.has(id)?explorerSelection.delete(id):explorerSelection.add(id);}
  else {explorerSelection.clear();explorerSelection.add(id);}
  explorerAnchor=id;explorerSyncSelection();
 },true);
 document.addEventListener('dblclick',e=>{const card=e.target.closest?.('.chip-card-wrap');if(card && !e.target.closest('.vault-file-export'))explorerAction('open', explorerCardId(card));});
 document.addEventListener('keydown',e=>{
  if(e.target.closest?.('input,textarea,dialog'))return;
  const id=[...explorerSelection][0];const mod=e.ctrlKey||e.metaKey;
  if(e.key==='Escape'){if(!document.getElementById('explorerMenu').hidden){explorerCloseMenu(true);return;}explorerSelection.clear();explorerSyncSelection();}
  else if(mod&&e.code==='KeyA'){e.preventDefault();document.querySelectorAll('.chip-card-wrap').forEach(el=>explorerSelection.add(explorerCardId(el)));explorerSyncSelection();}
  else if(mod&&e.code==='KeyZ'&&explorerUndo){e.preventDefault();vaultTry(()=>vaultAction('undoDrag',{undoId:explorerUndo}));}
  else if(id){if(mod&&['KeyC','KeyX'].includes(e.code)){e.preventDefault();explorerAction(e.code==='KeyC'?'copy':'cut',id);}else if(e.key==='Delete')explorerAction('delete',id);else if(e.key==='F2'){e.preventDefault();explorerEdit(tr('Переименовать'),files.find(f=>f.id===id).name,name=>vaultAction('rename',{id,name}));}else if(e.code==='Space'){e.preventDefault();openChipPreview(id);}else if(e.key==='Enter')explorerAction('take',id);}
 });
 vaultHost.onUndoReady(payload=>{explorerUndo=payload.undoId;showToast(tr('Файлы перемещены · Ctrl+Z — отменить'));});
 renderSidebar();explorerSyncSelection();
});

document.addEventListener('keydown',e=>{
 if(e.target.closest?.('input,textarea,dialog,#explorerMenu')||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
 const cards=[...document.querySelectorAll('.chip-card-wrap')];if(!cards.length)return;
 e.preventDefault();const ids=cards.map(explorerCardId);let index=ids.indexOf(explorerAnchor);
 const columns=Math.max(1,getComputedStyle(document.getElementById('filesGrid')).gridTemplateColumns.split(' ').length);
 const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];index=Math.max(0,Math.min(ids.length-1,index<0?0:index+step));
 if(!e.shiftKey)explorerSelection.clear();explorerSelection.add(ids[index]);explorerAnchor=ids[index];explorerSyncSelection();cards[index].focus();
});

function openRootFolderDialog() {
  explorerEdit(tr('Новая папка'), '', async name => {
    const {tab} = await vaultAction('createTab', {name, parentId:null});
    navigateToFolder(tab.id);
  });
}

const vaultSortOptions = [
  ['manual', tr('Порядок'), 'list'],
  ['name', tr('Имя'), 'case-sensitive'],
  ['type', tr('Формат'), 'files'],
  ['size', tr('Объём'), 'hard-drive'],
];
function openVaultSort(event) {
  const trigger = event.currentTarget;
  if (trigger.getAttribute('aria-expanded') === 'true') {
    explorerCloseMenu(true);
    return;
  }
  explorerMenu(event, vaultSortOptions.map(([value, label, icon]) => [label, () => {
    state.sortBy = value;
    trigger.querySelector('span').textContent = label;
    trigger.setAttribute('aria-label', tr('Сортировка: ') + label);
    renderVault();
  }, false, icon, value === state.sortBy]), trigger);
}

function openVaultTools(event) {
  const trigger = event.currentTarget;
  if (trigger.getAttribute('aria-expanded') === 'true') {
    explorerCloseMenu(true);
    return;
  }
  const tabId = state.currentFolderId;
  explorerMenu(event, [
    [tr('Вставить'), quickPasteChip, false, 'clipboard-paste'],
    [tr('Создать папку'), () => openModal('newFolderModal'), false, 'folder-plus'],
    [tr('Перенести файлы с диска…'), () => vaultTry(async () => {
      const paths = await vaultHost.pickFiles();
      if (paths?.length) await vaultImportFiles(paths, tabId || folders[0]?.id);
    }), false, 'file-input'],
    [tr('Перенести папку с диска…'), () => vaultTry(async () => {
      const paths = await vaultHost.pickFolder();
      if (!paths?.length) return;
      await vaultImportFiles(paths, tabId || folders[0]?.id, true);
    }), false, 'folder-input'],
    [tr('Показать в Проводнике'), () => vaultTry(() => vaultAction('folder', {tabId, all:!tabId})), false, 'folder-open'],
    [state.pinnedOnTop ? tr('Снять закрепление окна') : tr('Поверх остальных окон'), togglePinOnTop, false, 'pin'],
  ], trigger);
}
window.addEventListener('DOMContentLoaded', () => {
  vaultHost.windowControl('pin-state').then(result => { if (typeof result?.pinned === 'boolean') state.pinnedOnTop = result.pinned; });
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'vault-resize';
  grip.setAttribute('aria-label', tr('Изменить размер окна'));
  document.getElementById('appWindow').append(grip);
  grip.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    grip.setPointerCapture(event.pointerId);
    const {screenX, screenY} = event;
    const width = outerWidth, height = outerHeight;
    grip.onpointermove = move => vaultHost.resize({width:width + move.screenX - screenX, height:height + move.screenY - screenY});
    grip.onlostpointercapture = () => { grip.onpointermove = null; };
  });
});

const explorerPaste = quickPasteChip;
quickPasteChip = async function () {
  if (!await explorerPaste()) return;
  explorerCut.clear();
  explorerSyncSelection();
};
let vaultDragSource = null;
let vaultNativeDrag = false;
let vaultDropHighlight = null;

function highlightVaultDrop(target, className = 'drag-over') {
  if (vaultDropHighlight?.target === target && vaultDropHighlight.className === className) return;
  if (vaultDropHighlight) vaultDropHighlight.target.classList.remove(vaultDropHighlight.className);
  vaultDropHighlight = target ? {target, className} : null;
  target?.classList.add(className);
}

function startVaultNativeDrag(card, id, copy = false) {
  if (vaultNativeDrag) return;
  vaultNativeDrag = true;
  card.classList.add('dragging');
  vaultDragSource = {kind:'chip', id, card};
  highlightVaultDrop(null);
  vaultHost.drag({ids:explorerIds(id), icon:card.querySelector('img')?.src, copy});
}

function vaultDropTarget(target) {
  const sidebar = target.closest('#sidebarSlot');
  const row = target.closest('.explorer-folder, .folder-cartridge-wrap');
  const folderId = explorerFolderId(row);
  const tabId = folderId || (row ? folders[0]?.id : state.currentFolderId || folders[0]?.id);
  const card = target.closest('.chip-card-wrap');
  const before = !row && state.sortBy === 'manual' &&
    vaultDragSource?.kind === 'chip' && explorerCardId(card) !== vaultDragSource.id ? explorerCardId(card) : null;
  return {sidebar, row, folderId, tabId, card, before};
}

function acceptsVaultDrag(transfer) {
  return Boolean(vaultDragSource || transfer?.types.includes('Files') || transfer?.types.includes('text/plain'));
}

document.addEventListener('dragstart', event => {
  const card = event.target.closest('.chip-card-wrap');
  const id = explorerCardId(card);
  if (id) {
    // Start the OS drag while Chromium still owns the original drag gesture.
    // Switching from an HTML drag at the window edge cannot export real files.
    if (event.target.closest('.vault-file-export')) {
      event.preventDefault();
      startVaultNativeDrag(card, id, event.ctrlKey);
      return;
    }
    vaultDragSource = {kind:'chip', id, card};
    card.classList.add('dragging');
  } else {
    const folderId = explorerFolderId(event.target.closest('[data-folder-id]'));
    if (!folderId) return;
    vaultDragSource = {kind:'folder', id:folderId, card:event.target.closest('.folder-cartridge-wrap')};
  }
  event.dataTransfer.setData('application/x-capri-item', vaultDragSource.id);
  event.dataTransfer.effectAllowed = 'move';
});

document.addEventListener('dragover', event => {
  if (!acceptsVaultDrag(event.dataTransfer)) return;
  event.preventDefault();
  const target = vaultDropTarget(event.target);
  const allowsMove = /move|all|uninitialized/i.test(event.dataTransfer.effectAllowed);
  event.dataTransfer.dropEffect = allowsMove ? 'move' : 'copy';
  previewShelfOrder(event, target);
  if (target.before) highlightVaultDrop(target.card, 'is-drop-before');
  else if (target.sidebar && !vaultDragSource && event.dataTransfer.types.includes('Files')) highlightVaultDrop(target.sidebar, 'vault-drop-zone');
  else if (target.row) highlightVaultDrop(target.row);
  else highlightVaultDrop(target.sidebar || event.target.closest('#appWindow main'), 'vault-drop-zone');
});

document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) highlightVaultDrop(null);
});

document.addEventListener('dragend', () => {
  if (vaultNativeDrag) return;
  vaultDragSource?.card?.classList.remove('dragging');
  const canceled = vaultDragSource?.shelfMoved;
  vaultDragSource = null;
  highlightVaultDrop(null);
  if (canceled) renderVault();
});

document.addEventListener('drop', event => {
  if (!acceptsVaultDrag(event.dataTransfer)) return;
  event.preventDefault();
  highlightVaultDrop(null);
  const {sidebar, row, folderId, tabId, before} = vaultDropTarget(event.target);
  const source = vaultDragSource;
  const shelfBefore = source?.shelfBefore;
  const shelfMoved = source?.shelfMoved;
  vaultDragSource = null;
  source?.card?.classList.remove('dragging');
  if (shelfMoved && !row || shelfMoved && row?.classList.contains('folder-cartridge-wrap') && source?.kind === 'folder') {
    vaultTry(() => vaultAction(source.kind === 'folder' ? 'reorderTab' : 'move', {id:source.id, before:shelfBefore}));
    return;
  }
  if (source?.kind === 'folder') {
    const parentId = row ? folderId : sidebar ? null : state.currentFolderId;
    if (!parentId && (row || sidebar || event.target.closest('#appWindow main'))) {
      vaultTry(async () => {
        if (parentId) explorerExpanded.add(parentId);
        await vaultAction('moveTab', {id:source.id, parentId});
        animateVaultNavigation(5);
      });
    }
    return;
  }
  if (source?.kind === 'chip') {
    if (before) vaultTry(() => vaultAction('move', {id:source.id, before}));
    else if (tabId && explorerIds(source.id).some(id => files.find(file => file.id === id)?.folderId !== tabId)) {
      explorerAction('moveToTab', source.id, {tabId});
    }
    return;
  }
  const paths = [...event.dataTransfer.files].map(file => vaultHost.pathForFile(file)).filter(Boolean);
  const text = event.dataTransfer.files.length ? '' : event.dataTransfer.getData('text/plain');
  if (paths.length || text) vaultTry(() => vaultImportFiles(paths, tabId, Boolean(sidebar), text));
});

vaultHost.onDragDone(effect => {
  vaultDragSource?.card?.classList.remove('dragging');
  vaultDragSource = null;
  highlightVaultDrop(null);
  vaultNativeDrag = false;
  if (effect === 'move') vaultRefresh();
});

// Move existing nodes while dragging so loaded previews and the native drag image survive.
function previewShelfOrder(event, target) {
  const source = vaultDragSource;
  if (!source?.card || state.sortBy !== 'manual') return;
  const grid = source.card.parentElement;
  if (!grid?.matches('#filesGrid,#foldersGrid')) return;
  const over = source.kind === 'folder' ? target.row : target.card;
  if (!over || over === source.card || over.parentElement !== grid) return;
  const rect = over.getBoundingClientRect();
  const after = event.clientX > rect.left + rect.width / 2;
  const anchor = after ? over.nextElementSibling : over;
  if (anchor === source.card || source.card.nextElementSibling === anchor) return;
  const cards = [...grid.children];
  const positions = cards.map(card => card.getBoundingClientRect());
  grid.insertBefore(source.card, anchor);
  source.shelfMoved = true;
  source.shelfBefore = source.kind === 'folder' ? source.card.nextElementSibling?.dataset.folderId : source.card.nextElementSibling?.dataset.chipId;
  if (document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cards.forEach((card, i) => {
    if (card === source.card) return;
    const next = card.getBoundingClientRect();
    card.getAnimations().forEach(animation => animation.cancel());
    card.animate([{transform:`translate(${positions[i].left-next.left}px,${positions[i].top-next.top}px)`},{transform:'none'}], {duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});
  });
}
