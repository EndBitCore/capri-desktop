import {windowArrival} from './window-effects.mjs';
import { icons, kindIcon, badgeText, formatBytes, formatDate, escapeHtml, showToast } from './backpack-ui.js';
import { renderFolderMenu, renderContextMenu, renderRenamePopover } from './backpack-popovers.js';
import { createDeckScroller } from './backpack-scroll.js';

const host = window.chip;
const TYPES = [
  { value: 'all', label: 'Всё' },
  { value: 'media', label: 'Медиа' },
  { value: 'text', label: 'Текст' },
  { value: 'link', label: 'Ссылки' },
  { value: 'file', label: 'Файлы' },
];

const shell = document.getElementById('chip-window');
const countEl = document.getElementById('chip-total-badge');
const folderStepperEl = document.getElementById('ct-folder-stepper');
const folderPrevBtn = folderStepperEl.querySelector('[data-step="prev"]');
const folderNextBtn = folderStepperEl.querySelector('[data-step="next"]');
const folderValBtn = folderStepperEl.querySelector('.bp-stepper__val');
const folderPipsEl = folderStepperEl.querySelector('.bp-stepper__pips');
const openFolderBtn = document.getElementById('btn-open-folder');
const createFolderBtn = document.getElementById('btn-add-fence');
const pinTopBtn = document.getElementById('btn-pin');
const captureBtn = document.getElementById('btn-clipboard');
const closeBtn = document.getElementById('btn-close');
const searchEl = document.getElementById('chip-search');
const searchClearEl = document.getElementById('ct-search-clear');
const typesEl = document.getElementById('filter-pills');
const deckEl = document.getElementById('deskbox-grid');
const navTreeEl = document.getElementById('nav-tree');
const breadcrumbsEl = document.getElementById('breadcrumbs');
const navUpBtn = document.getElementById('nav-up');
const scrollLeftBtn = document.getElementById('ct-scroll-left');
const scrollRightBtn = document.getElementById('ct-scroll-right');
const readerEl = document.getElementById('ct-reader');
const selBarEl = document.getElementById('ct-sel-bar');
const folderMenuEl = document.getElementById('ct-folder-menu');
const ctxMenuEl = document.getElementById('ct-ctx-menu');
const renamePopoverEl = document.getElementById('ct-rename-popover');
const resizeHandleEl = document.getElementById('ct-resize-handle');

const scroller = createDeckScroller({
  deckWrapEl: deckEl.parentElement,
  deckEl,
  leftBtn: scrollLeftBtn,
  rightBtn: scrollRightBtn,
  isReaderOpen: () => readerOpen,
});
let cardPositions = new Map();
function animateReflow() {
  const next = new Map();
  const reduced = document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const card of deckEl.querySelectorAll('.ct-card')) {
    const now = { x: card.offsetLeft, y: card.offsetTop };
    const before = cardPositions.get(card.dataset.id);
    if (!reduced && before && (before.x !== now.x || before.y !== now.y))
      card.animate([{ transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    next.set(card.dataset.id, now);
  }
  cardPositions = next;
}
new ResizeObserver(animateReflow).observe(deckEl);

folderPrevBtn.innerHTML = icons.chevLeft();
folderNextBtn.innerHTML = icons.chevRight();
openFolderBtn.innerHTML = icons.folderOpen();
pinTopBtn.innerHTML = icons.pin();
async function updatePin(action) {
  pinTopBtn.disabled = true;
  try {
    const result = await host.windowControl(action);
    if (!result?.ok) throw new Error('Не удалось изменить закрепление чипа.');
    pinTopBtn.setAttribute('aria-pressed', String(result.pinned));
    pinTopBtn.classList.toggle('is-pinned', result.pinned);
    pinTopBtn.title = result.pinned ? 'Открепить чип' : 'Закрепить чип поверх окон';
  } catch (error) { showToast(shell, error.message || 'Не удалось изменить закрепление', true); }
  finally { pinTopBtn.disabled = false; }
}
pinTopBtn.onclick = () => updatePin('pin-top');
updatePin('pin-state');
captureBtn.innerHTML = icons.clipboard();
closeBtn.innerHTML = icons.close();

scrollLeftBtn.innerHTML = icons.chevLeft();
scrollRightBtn.innerHTML = icons.chevRight();

let state = { tabs: [], items: [] };
let activeFolderId = new URLSearchParams(location.search).get('tab');
let viewFolderId = null;
let createParentId = null;
let folderContextId = null;
let draggedTabId = null;
let activeType = 'all';
const collapsedSections = new Set();
let selectedId = null;
let lastAnchorId = null;
let lastUndoId = null;
let lastUndoExpires = 0;
let readerOpen = false;
let folderMenuOpen = false;
let folderTransition = false;
let editingFolderId = null;
let ctxState = null;
let ctxFoldersOpen = false;
let renamingItemId = null;
let nativeDragging = false;
let pointerDownOnCard = false;
let pendingRefresh = false;
let lastStateKey = '';
let lastDraggedCard = null;
let draggedIds = new Set();
const selectedIds = new Set();
let cutIds = new Set();
let suppressClickUntil = 0;
let refreshVersion = 0;
const previews = new Map();

function folderIdOf(item) {
  return item.tabId || state.tabs[0]?.id || null;
}

function activeFolderName() {
  return (state.tabs.find(t => t.id === activeFolderId) || state.tabs[0])?.name || 'Основное';
}

function matchesKind(item, kind) {
  if (kind === 'all') return true;
  if (kind === 'file') return item.kind === 'file' || Boolean(item.directory);
  return item.kind === kind;
}

function folderItems(folderId = activeFolderId) {
  return state.items.filter(item => folderIdOf(item) === folderId);
}

function visibleItems() {
  const query = searchEl.value.toLocaleLowerCase().trim();
  const filtered = state.items.filter(item => {
    if (viewFolderId && !isInFolderTree(folderIdOf(item), viewFolderId)) return false;
    if (!matchesKind(item, activeType)) return false;
    if (!query) return true;
    const section = state.tabs.find(tab => tab.id === folderIdOf(item));
    return [item.name, item.text, section?.name, ...(item.tags || [])].some(v => v?.toLocaleLowerCase().includes(query));
  });
  return filtered.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

function isInFolderTree(id, ancestorId) {
  while (id) {
    if (id === ancestorId) return true;
    id = state.tabs.find(tab => tab.id === id)?.parentId || null;
  }
  return false;
}

function activeSelectionIds(fallbackId) {
  if (selectedIds.size > 0 && (!fallbackId || selectedIds.has(fallbackId))) {
    return [...selectedIds];
  }
  return fallbackId ? [fallbackId] : [];
}

function stateFingerprint(next) {
  const tabs = (next.tabs || []).map(t => `${t.id}:${t.name}:${t.folder}`).join('|');
  const items = (next.items || []).map(i =>
    `${i.id}:${i.name}:${i.tabId || ''}:${i.kind}:${i.pinned ? 1 : 0}:${i.bytes || 0}:${(i.text || '').length}:${(i.tags || []).join(',')}`
  ).join('|');
  return `${next.motion || 'auto'}#${tabs}#${items}`;
}

function syncCardClasses() {
  for (const card of deckEl.querySelectorAll('.ct-card')) {
    const id = card.dataset.id;
    card.classList.toggle('is-active', id === selectedId);
    card.setAttribute('aria-selected', String(id === selectedId));
    card.classList.toggle('is-multi-selected', selectedIds.has(id));
    card.classList.toggle('is-cut', cutIds.has(id));
  }
  renderSelectionBar();
}

function closePopovers() {
  folderContextId = null;
  folderMenuOpen = false;
  editingFolderId = null;
  ctxState = null;
  ctxFoldersOpen = false;
  renamingItemId = null;
  folderMenuEl.hidden = true;
  ctxMenuEl.hidden = true;
  renamePopoverEl.hidden = true;
  folderStepperEl.classList.remove('is-open');
  folderValBtn.setAttribute('aria-expanded', 'false');
}

const folderDialog = document.createElement('dialog');
folderDialog.className = 'folder-dialog';
folderDialog.innerHTML = '<form><h2></h2><label>Название папки<input name="name" required maxlength="64" autocomplete="off"></label><p class="folder-dialog__error" role="alert"></p><div><button type="button" data-cancel>Отмена</button><button type="submit">Создать</button></div></form>';
document.body.append(folderDialog);
folderDialog.querySelector('[data-cancel]').onclick = () => folderDialog.close();
let folderDialogAction = null;
folderDialog.querySelector('form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = folderDialog.querySelector('input').value.trim();
  if (!name || !folderDialogAction) return;
  const submit = folderDialog.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const result = await folderDialogAction(name);
    if (!result?.ok) throw Error(result?.error || 'Не удалось сохранить папку');
    folderDialog.close();
    await refresh(undefined, { force: true });
  } catch (error) { folderDialog.querySelector('.folder-dialog__error').textContent = error.message; }
  finally { submit.disabled = false; }
});
function editFolderDialog(parentId = null, folder = null) {
  closePopovers();
  folderDialog.querySelector('h2').textContent = folder ? 'Переименовать папку' : `Создать папку${parentId ? ` в «${state.tabs.find(tab => tab.id === parentId)?.name || ''}»` : ''}`;
  folderDialog.querySelector('input').value = folder?.name || 'Новая папка';
  folderDialog.querySelector('[type="submit"]').textContent = folder ? 'Сохранить' : 'Создать';
  folderDialog.querySelector('.folder-dialog__error').textContent = '';
  folderDialogAction = name => host.action(folder ? 'renameTab' : 'createTab', folder ? { id: folder.id, name } : { name, parentId });
  if (!folderDialog.open) folderDialog.showModal();
  folderDialog.querySelector('input').focus();
  folderDialog.querySelector('input').select();
}
function showFolderContext(event, id) {
  event.preventDefault();
  event.stopPropagation();
  closePopovers();
  folderContextId = id;
  const folder = state.tabs.find(tab => tab.id === id);
  ctxMenuEl.innerHTML = '<button type="button" class="ct-ctx-item" data-folder="open">Открыть папку</button><button type="button" class="ct-ctx-item" data-folder="reveal">Показать в Проводнике</button><button type="button" class="ct-ctx-item" data-folder="create">Создать вложенную папку</button><button type="button" class="ct-ctx-item" data-folder="rename">Переименовать</button><button type="button" class="ct-ctx-item is-del" data-folder="delete">Удалить папку</button>';
  ctxMenuEl.hidden = false;
  const rect = shell.getBoundingClientRect();
  ctxMenuEl.style.left = `${Math.max(12, Math.min(event.clientX - rect.left, rect.width - ctxMenuEl.offsetWidth - 12))}px`;
  ctxMenuEl.style.top = `${Math.max(24, Math.min(event.clientY - rect.top, rect.height - ctxMenuEl.offsetHeight - 24))}px`;
  ctxMenuEl.querySelector('[data-folder="delete"]').disabled = state.tabs.length <= 1;
  ctxMenuEl.querySelectorAll('[data-folder]').forEach(button => button.onclick = async () => {
    closePopovers();
    switch (button.dataset.folder) {
      case 'open': selectFolder(id); break;
      case 'reveal': await runAction('folder', { tabId: id }); break;
      case 'create': editFolderDialog(id); break;
      case 'rename': editFolderDialog(null, folder); break;
      case 'delete': if (await runAction('deleteTab', { id })) await refresh(undefined, { force: true }); break;
    }
  });
}

async function runAction(name, input, toastMsg) {
  try {
    const res = await host.action(name, input);
    if (res?.ok === false) throw Error(res.error || 'Операция не выполнена.');
    if (toastMsg) showToast(shell, toastMsg);
    return res || { ok: true };
  } catch (error) {
    showToast(shell, error.message || String(error), true);
    return null;
  }
}

async function importInput(input, move = false, targetTabId = activeFolderId) {
  if (!input.files?.length && !input.text?.trim()) return;
  try {
    const res = await host.add({ ...input, tabId: targetTabId, move });
    if (!res?.ok) throw Error(res?.error || 'Не удалось добавить.');
    if (res.items?.[0]?.id) {
      selectedId = res.items[0].id;
      lastAnchorId = selectedId;
    }
    await refresh(undefined, { force: true });
    showToast(shell, `+${res.items?.length || 1}`);
  } catch (error) {
    showToast(shell, error.message || String(error), true);
  }
}

async function refresh(preferredTabId, { force = false } = {}) {
  if ((nativeDragging || pointerDownOnCard) && !force) {
    pendingRefresh = true;
    return;
  }
  const version = ++refreshVersion;
  try {
    const next = await host.state();
    if (version !== refreshVersion || !next?.items) return;
    if ((nativeDragging || pointerDownOnCard) && !force) {
      pendingRefresh = true;
      return;
    }
    const nextKey = stateFingerprint(next);
    state = next;
    document.documentElement.dataset.motion = state.motion || 'auto';
    if (viewFolderId && !state.tabs.some(tab => tab.id === viewFolderId)) viewFolderId = null;

    const validTab = state.tabs.some(t => t.id === (preferredTabId || activeFolderId));
    activeFolderId = (preferredTabId && state.tabs.some(t => t.id === preferredTabId) && preferredTabId)
      || (validTab && activeFolderId)
      || state.tabs[0]?.id || null;
    const ids = new Set(state.items.map(item => item.id));
    for (const id of previews.keys()) if (!ids.has(id)) previews.delete(id);
    for (const id of selectedIds) if (!ids.has(id)) selectedIds.delete(id);
    for (const id of cutIds) if (!ids.has(id)) cutIds.delete(id);

    if (!force && !preferredTabId && nextKey === lastStateKey) return;
    lastStateKey = nextKey;
    render();
  } catch (error) {
    showToast(shell, error.message || String(error), true);
  }
}

function getPreview(id) {
  if (!previews.has(id)) {
    previews.set(id, host.preview(id).catch(() => ''));
  }
  return previews.get(id);
}

function stepFolder(delta) {
  const views = [null, ...state.tabs.map(tab => tab.id)];
  const idx = Math.max(0, views.indexOf(viewFolderId));
  selectFolder(views[(idx + delta + views.length) % views.length]);
}

function selectFolder(id) {
  viewFolderId = id || null;
  if (!id) { render(); return; }
  if (id !== activeFolderId) folderTransition = true;
  activeFolderId = id;
  collapsedSections.delete(id);
  selectedIds.clear();
  readerOpen = false;
  closePopovers();
  folderValBtn.classList.remove('is-step');
  void folderValBtn.offsetWidth;
  folderValBtn.classList.add('is-step');
  scroller.reset();
  render();
  deckEl.querySelector(`.persona-zone[data-tab-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
}

async function takeItem(item) {
  if (item.directory) {
    await runAction('open', { id: item.id });
    closePopovers();
    return;
  }
  const res = await runAction('take', { id: item.id }, `В чат: ${item.name}`);
  if (!res) return;
  closePopovers();
  readerOpen = false;
  await refresh();
}

async function performCut(ids) {
  if (!ids.length) return;
  const res = await runAction('cut', { id: ids[0], ids });
  if (!res) return;
  cutIds = new Set(ids);
  syncCardClasses();
  showToast(shell, ids.length > 1 ? `Вырезано: ${ids.length} — Ctrl+V в Проводник` : 'Вырезано — вставьте Ctrl+V в Проводник');
}

async function performCopy(ids) {
  if (!ids.length) return;
  const res = await runAction('copy', { id: ids[0], ids });
  if (!res) return;
  cutIds.clear();
  syncCardClasses();
  showToast(shell, ids.length > 1 ? `Скопировано: ${ids.length}` : 'Скопировано');
}

async function performExport(action, ids, copy = false) {
  if (!ids.length) return;
  const res = await runAction(action, { id: ids[0], ids, copy });
  if (!res || res.canceled) return;
  if (!copy) {
    for (const id of ids) selectedIds.delete(id);
  }
  await refresh(undefined, { force: true });
  if (action === 'desktop') {
    showToast(shell, ids.length > 1 ? `На рабочий стол: ${ids.length}` : 'На рабочий стол');
  } else {
    showToast(shell, ids.length > 1 ? `Перенесено: ${ids.length}` : 'Перенесено в папку');
  }
}

async function performDelete(ids) {
  if (!ids.length) return;
  const res = await runAction('delete', { id: ids[0], ids }, ids.length > 1 ? `Удалено: ${ids.length}` : 'Удалено');
  if (!res) return;
  for (const id of ids) {
    selectedIds.delete(id);
    cutIds.delete(id);
  }
  await refresh(undefined, { force: true });
}

function openRename(item) {
  if (!item) return;
  closePopovers();
  renamingItemId = item.id;
  renderRenamePopover({
    shell,
    renameEl: renamePopoverEl,
    item,
    onSave: async (id, name) => {
      const clean = name.trim();
      if (!clean) return;
      if (await runAction('rename', { id, name: clean }, 'Переименовано')) {
        closePopovers();
        await refresh(undefined, { force: true });
      }
    },
    onCancel: () => closePopovers(),
  });
}

function renderFolderStepper() {
  const current = state.tabs.find(f => f.id === activeFolderId) || state.tabs[0];
  activeFolderId = current?.id || null;
  const viewed = state.tabs.find(f => f.id === viewFolderId);
  document.getElementById('footer-deck').textContent = document.getElementById('deck-name').textContent = viewed?.name || 'Все папки';
  folderPipsEl.innerHTML = [{ id: null }, ...state.tabs]
    .map(f => `<i class="${f.id === viewFolderId ? 'is-active' : ''}"></i>`)
    .join('');
  const chain = [];
  let cursor = state.tabs.find(tab => tab.id === viewFolderId);
  while (cursor && chain.length < state.tabs.length) {
    chain.unshift(cursor);
    cursor = state.tabs.find(tab => tab.id === cursor.parentId);
  }
  breadcrumbsEl.replaceChildren();
  const crumb = (label, id) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'deck-title-btn';
    button.textContent = label;
    button.addEventListener('click', () => selectFolder(id));
    breadcrumbsEl.append(button);
  };
  crumb('Все папки', null);
  for (const tab of chain) { breadcrumbsEl.append(' › '); crumb(tab.name, tab.id); }
  navUpBtn.disabled = !viewFolderId;
  navTreeEl.innerHTML = '<span class="tree-group-label">Проводник</span>';
  const addTree = (parentId, depth = 0) => {
    for (const tab of state.tabs.filter(entry => (entry.parentId || null) === parentId)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `tree-item${viewFolderId === tab.id ? ' is-active' : ''}`;
      button.dataset.tabId = tab.id;
      button.style.paddingLeft = `${14 + depth * 16}px`;
      button.innerHTML = `<span class="tree-item__left">${icons.folderOpen()}<span class="tree-item__name">${escapeHtml(tab.name)}</span></span><span class="tree-item__cnt">${folderItems(tab.id).length}</span>`;
      button.addEventListener('click', () => selectFolder(tab.id));
      button.addEventListener('contextmenu', event => showFolderContext(event, tab.id));
      button.addEventListener('dragover', event => { event.preventDefault(); button.classList.add('is-drop-target'); scrollDuringDrag(event); });
      button.addEventListener('dragleave', () => button.classList.remove('is-drop-target'));
      button.addEventListener('drop', async event => {
        event.preventDefault(); event.stopPropagation(); button.classList.remove('is-drop-target'); stopDragScroll();
        if (draggedTabId) {
          const id = draggedTabId; draggedTabId = null;
          if (id !== tab.id && await runAction('moveTab', { id, parentId: tab.id })) await refresh(undefined, { force: true });
        } else if (draggedIds.size) {
          const ids = [...draggedIds]; draggedIds.clear();
          if (await runAction('moveToTab', { id: ids[0], ids, tabId: tab.id })) await refresh(undefined, { force: true });
        } else {
          const files = Array.from(event.dataTransfer?.files || [], file => host.pathForFile(file)).filter(Boolean);
          const text = event.dataTransfer?.getData('text/plain') || event.dataTransfer?.getData('text/uri-list');
          await importInput(files.length ? { files } : { text }, !(event.ctrlKey || event.metaKey), tab.id);
        }
      });
      navTreeEl.append(button);
      addTree(tab.id, depth + 1);
    }
  };
  const all = document.createElement('button');
  all.type = 'button'; all.className = `tree-item${!viewFolderId ? ' is-active' : ''}`;
  all.innerHTML = `<span class="tree-item__left">▦ <span class="tree-item__name">Все папки</span></span><span class="tree-item__cnt">${state.items.length}</span>`;
  all.addEventListener('click', () => selectFolder(null));
  navTreeEl.append(all);
  addTree(null);
}

function renderTypePills(itemsInFolder) {
  const counts = { all: itemsInFolder.length, media: 0, text: 0, link: 0, file: 0 };
  itemsInFolder.forEach(item => {
    if (item.directory || item.kind === 'file') counts.file += 1;
    else if (counts[item.kind] !== undefined) counts[item.kind] += 1;
  });
  typesEl.replaceChildren();
  TYPES.forEach(t => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.cat = t.value;
    btn.className = `filter-pill${activeType === t.value ? ' is-active' : ''}`;
    btn.setAttribute('aria-pressed', String(activeType === t.value));
    btn.textContent = t.label;
    btn.title = `${t.label}: ${counts[t.value]}`;
    btn.addEventListener('click', () => {
      activeType = t.value;
      readerOpen = false;
      render();
    });
    typesEl.appendChild(btn);
  });
}

function renderSelectionBar() {
  if (readerOpen || selectedIds.size < 2) {
    selBarEl.hidden = true;
    selBarEl.replaceChildren();
    return;
  }
  const ids = [...selectedIds];
  selBarEl.hidden = false;
  selBarEl.innerHTML = `
    <span class="ct-sel-bar__count">Выбрано: ${ids.length}</span>
    <div class="ct-sel-bar__acts">
      <button type="button" class="bp-btn" data-sel="desktop" title="На рабочий стол">${icons.desktop()} Стол</button>
      <button type="button" class="bp-btn" data-sel="moveToDirectory" title="Переместить в папку…">${icons.folderMove()} В папку…</button>
      <button type="button" class="bp-btn" data-sel="cut" title="Вырезать (Ctrl+X)">${icons.scissors()}</button>
      <button type="button" class="bp-btn is-danger" data-sel="delete" title="Удалить (Delete)">${icons.trash()}</button>
      <button type="button" class="bp-icon-btn is-close ct-sel-bar__clear" data-sel="clear" title="Снять выделение" aria-label="Снять выделение">${icons.close()}</button>
    </div>
  `;
  selBarEl.querySelector('[data-sel="desktop"]').addEventListener('click', () => performExport('desktop', ids));
  selBarEl.querySelector('[data-sel="moveToDirectory"]').addEventListener('click', () => performExport('moveToDirectory', ids));
  selBarEl.querySelector('[data-sel="cut"]').addEventListener('click', () => performCut(ids));
  selBarEl.querySelector('[data-sel="delete"]').addEventListener('click', () => performDelete(ids));
  selBarEl.querySelector('[data-sel="clear"]').addEventListener('click', () => {
    selectedIds.clear();
    syncCardClasses();
  });
}

function renderReader(item) {
  if (!readerOpen || !item) {
    readerEl.hidden = true;
    readerEl.replaceChildren();
    renderSelectionBar();
    return;
  }
  selBarEl.hidden = true;
  readerEl.hidden = false;
  let bodyHtml = `<pre class="ct-reader__text">${escapeHtml(item.name)} (${item.directory ? 'Папка' : formatBytes(item.bytes)})</pre>`;
  if (item.kind === 'text') {
    bodyHtml = `<pre class="ct-reader__text">${escapeHtml(item.text)}</pre>`;
  } else if (item.kind === 'link') {
    bodyHtml = `<span class="ct-reader__url">${escapeHtml(item.text)}</span>`;
  } else if (item.kind === 'media') {
    bodyHtml = `<pre class="ct-reader__text">Загрузка…</pre>`;
  }

  readerEl.innerHTML = `
    <div class="ct-reader__head">
      <div class="ct-reader__meta">
        <span class="bp-kind-badge">${escapeHtml(badgeText(item))}</span>
        <strong>${escapeHtml(item.name)}</strong>
        <span>${item.directory ? 'Папка' : formatBytes(item.bytes)} · ${formatDate(item.created)}</span>
      </div>
      <div class="ct-reader__acts">
        ${item.directory ? '' : '<button type="button" class="bp-btn is-green" data-reader="take">В чат →</button>'}
        <button type="button" class="bp-btn" data-reader="copy" title="Скопировать">${icons.copy()}</button>
        <button type="button" class="bp-icon-btn is-close ct-reader__close" data-reader="close" title="Скрыть" aria-label="Скрыть">${icons.close()}</button>
      </div>
    </div>
    <div class="ct-reader__scroll">${bodyHtml}</div>
  `;

  if (item.kind === 'media') {
    const scrollBox = readerEl.querySelector('.ct-reader__scroll');
    getPreview(item.id).then(url => {
      if (!readerOpen || selectedId !== item.id || !scrollBox.isConnected) return;
      if (url) scrollBox.innerHTML = `<img class="ct-reader__img" src="${escapeHtml(url)}" alt="${escapeHtml(item.name)}">`;
      else scrollBox.innerHTML = `<pre class="ct-reader__text">${escapeHtml(item.name)} (${formatBytes(item.bytes)})</pre>`;
    });
  }

  readerEl.querySelector('[data-reader="take"]')?.addEventListener('click', () => takeItem(item));
  readerEl.querySelector('[data-reader="copy"]').addEventListener('click', () => performCopy([item.id]));
  readerEl.querySelector('[data-reader="close"]').addEventListener('click', () => {
    readerOpen = false;
    render();
  });
}

function drawFolderMenu() {
  renderFolderMenu({
    shell,
    folderStepperEl,
    folderMenuEl,
    tabs: state.tabs,
    items: state.items,
    activeFolderId,
    editingFolderId,
    open: folderMenuOpen,
    onSelectFolder: selectFolder,
    onStartEdit: id => { editingFolderId = id; drawFolderMenu(); },
    onCancelEdit: () => { editingFolderId = null; drawFolderMenu(); },
    onRenameFolder: async (id, name) => {
      const clean = name.trim();
      if (!clean) return;
      if (await runAction('renameTab', { id, name: clean })) {
        editingFolderId = null;
        await refresh(undefined, { force: true });
      }
    },
    onDeleteFolder: async (id, hadItems) => {
      const res = await runAction('deleteTab', { id }, hadItems ? 'Папка удалена, чипы перенесены' : 'Папка удалена');
      if (!res) return;
      if (activeFolderId === id) activeFolderId = res.fallbackTabId;
      await refresh(activeFolderId, { force: true });
    },
    onCreateFolder: async name => {
      const clean = name.trim();
      if (!clean) return;
      const res = await runAction('createTab', { name: clean, parentId: createParentId });
      if (!res?.tab) return;
      createParentId = null;
      closePopovers();
      activeFolderId = res.tab.id;
      await refresh(activeFolderId, { force: true });
      showToast(shell, `Папка «${res.tab.name}» создана`);
    },
  });
}

function drawContextMenu() {
  const item = ctxState ? state.items.find(entry => entry.id === ctxState.itemId) : null;
  if (!item) ctxState = null;
  const targetIds = item ? activeSelectionIds(item.id) : [];
  renderContextMenu({
    shell,
    ctxMenuEl,
    item,
    tabs: state.tabs,
    ctxState,
    ctxFoldersOpen,
    selectedCount: targetIds.length,
    onToggleFolders: () => { ctxFoldersOpen = !ctxFoldersOpen; drawContextMenu(); },
    onMoveToFolder: async (chipId, targetId, same) => {
      if (same) { closePopovers(); return; }
      const ids = activeSelectionIds(chipId);
      const target = state.tabs.find(t => t.id === targetId);
      if (await runAction('moveToTab', { id: chipId, ids, tabId: targetId }, target ? `→ ${target.name}` : '')) {
        closePopovers();
        readerOpen = false;
        selectedIds.clear();
        await refresh(undefined, { force: true });
      }
    },
    onAction: async (name, targetItem) => {
      const ids = activeSelectionIds(targetItem.id);
      if (name === 'take') await takeItem(targetItem);
      else if (name === 'peek') {
        selectedId = targetItem.id;
        readerOpen = true;
        closePopovers();
        render();
      } else if (name === 'cut') {
        closePopovers();
        await performCut(ids);
      } else if (name === 'copy') {
        closePopovers();
        await performCopy(ids);
      } else if (name === 'open') {
        await runAction('open', { id: targetItem.id });
        closePopovers();
      } else if (name === 'reveal') {
        await runAction('reveal', { id: targetItem.id });
        closePopovers();
      } else if (name === 'rename') {
        openRename(targetItem);
      } else if (name === 'desktop' || name === 'moveToDirectory') {
        closePopovers();
        await performExport(name, ids);
      } else if (name === 'pin') {
        await runAction('pin', { id: targetItem.id });
        closePopovers();
        await refresh(undefined, { force: true });
      } else if (name === 'del') {
        closePopovers();
        await performDelete(ids);
      }
    },
  });
}

function attachCardDrag(card, item) {
  card.addEventListener('pointerdown', event => {
    if (event.button === 0 && !event.target.closest('button,input')) {
      pointerDownOnCard = true;
    }
  });
  card.addEventListener('dragstart', event => {
    if (event.target.closest('button,input')) { event.preventDefault(); return; }
    suppressClickUntil = performance.now() + 300;
    lastDraggedCard = card;
    draggedIds = new Set(selectedIds.has(item.id) ? selectedIds : [item.id]);
    if (event.altKey) {
      nativeDragging = true;
      event.preventDefault();
      host.drag({ ids: [...draggedIds], icon: card.querySelector('img')?.src, copy: event.ctrlKey });
    } else {
      event.dataTransfer.setData('text/plain', item.id);
      event.dataTransfer.effectAllowed = 'move';
    }
    requestAnimationFrame(() => {
      if (nativeDragging) for (const el of deckEl.querySelectorAll('.ct-card'))
        if (draggedIds.has(el.dataset.id)) el.classList.add('is-grabbed');
    });
  });
}

window.addEventListener('pointerup', () => {
  if (!pointerDownOnCard) return;
  pointerDownOnCard = false;
  if (pendingRefresh && !nativeDragging) {
    pendingRefresh = false;
    refresh();
  }
});
window.addEventListener('pointercancel', () => {
  if (!pointerDownOnCard) return;
  pointerDownOnCard = false;
  if (pendingRefresh && !nativeDragging) {
    pendingRefresh = false;
    refresh();
  }
});

document.addEventListener('dragend', event => {
  stopDragScroll();
  if (nativeDragging) host.finishDrag({ effect: event.dataTransfer?.dropEffect || 'none', copy: event.ctrlKey });
  draggedIds.clear();
  draggedTabId = null;
  clearCardDragStyles();
});
document.addEventListener('keydown', event => {
  if (nativeDragging && event.key === 'Escape') host.finishDrag({ effect: 'none' });
});

function clearCardDragStyles() {
  for (const el of deckEl.querySelectorAll('.ct-card')) {
    el.classList.remove('is-dragging', 'is-drop-before', 'is-grabbed');
  }
}

let dragScrollY = null;
let dragScrollFrame = 0;
let dragScrollTime = 0;
function stopDragScroll() {
  cancelAnimationFrame(dragScrollFrame);
  dragScrollFrame = 0;
  dragScrollY = null;
  dragScrollTime = 0;
}
function dragScrollTick(now) {
  const rect = deckEl.getBoundingClientRect();
  const edge = Math.min(72, rect.height / 4);
  let speed = 0;
  if (dragScrollY != null && dragScrollY >= rect.top - 12 && dragScrollY <= rect.bottom + 12) {
    if (dragScrollY < rect.top + edge) speed = -Math.min(1, (rect.top + edge - dragScrollY) / edge);
    else if (dragScrollY > rect.bottom - edge) speed = Math.min(1, (dragScrollY - rect.bottom + edge) / edge);
  }
  if (speed) deckEl.scrollTop += speed * 22 * Math.min(2, (now - (dragScrollTime || now)) / 16.7);
  dragScrollTime = now;
  dragScrollFrame = requestAnimationFrame(dragScrollTick);
}
function scrollDuringDrag(event) {
  dragScrollY = event.clientY;
  if (!dragScrollFrame) dragScrollFrame = requestAnimationFrame(dragScrollTick);
}

const marquee = document.createElement('div');
marquee.className = 'ct-marquee';
marquee.hidden = true;
deckEl.parentElement.append(marquee);
deckEl.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('.ct-card')) return;
  const start = { x: event.clientX, y: event.clientY };
  const keepPrior = event.ctrlKey || event.metaKey;
  const prior = keepPrior ? new Set(selectedIds) : new Set();
  let dragged = false;
  deckEl.setPointerCapture(event.pointerId);
  const move = current => {
    if (!dragged && Math.hypot(current.clientX - start.x, current.clientY - start.y) < 4) return;
    dragged = true;
    marquee.hidden = false;
    const box = deckEl.parentElement.getBoundingClientRect();
    const left = Math.min(start.x, current.clientX), top = Math.min(start.y, current.clientY);
    const right = Math.max(start.x, current.clientX), bottom = Math.max(start.y, current.clientY);
    Object.assign(marquee.style, { left: `${left - box.left}px`, top: `${top - box.top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    selectedIds.clear();
    for (const id of prior) selectedIds.add(id);
    for (const card of deckEl.querySelectorAll('.ct-card')) {
      const r = card.getBoundingClientRect();
      if (r.left < right && r.right > left && r.top < bottom && r.bottom > top) selectedIds.add(card.dataset.id);
    }
    syncCardClasses();
  };
  const done = () => {
    marquee.hidden = true;
    if (!dragged && !keepPrior && selectedIds.size) {
      selectedIds.clear();
      syncCardClasses();
    }
    deckEl.removeEventListener('pointermove', move);
    deckEl.removeEventListener('pointerup', done);
    deckEl.removeEventListener('pointercancel', done);
  };
  deckEl.addEventListener('pointermove', move);
  deckEl.addEventListener('pointerup', done);
  deckEl.addEventListener('pointercancel', done);
});

function render() {
  renderFolderStepper();
  renderTypePills(state.items);
  countEl.textContent = `${state.items.length} ЧИП.`;

  const visible = visibleItems();
  if (!visible.some(entry => entry.id === selectedId)) {
    selectedId = visible[0]?.id || null;
    readerOpen = false;
  }

  const prevScroll = deckEl.scrollLeft, prevTop = deckEl.scrollTop;
  deckEl.replaceChildren();
  if (!visible.length && ((activeType !== 'all' || searchEl.value.trim()) || !state.tabs.length)) {
    const empty = document.createElement('div');
    empty.className = 'ct-empty';
    if (state.items.length && (activeType !== 'all' || searchEl.value.trim())) {
      empty.innerHTML = '<span>Нет совпадений</span><button type="button" class="bp-btn">Показать всё</button>';
      empty.querySelector('button').addEventListener('click', () => {
        activeType = 'all';
        searchEl.value = '';
        searchClearEl.hidden = true;
        render();
      });
    } else {
      empty.textContent = 'Чипов пока нет — добавьте файл или текст из буфера';
    }
    deckEl.appendChild(empty);
    scroller.reset();
    renderReader(null);
    if (folderMenuOpen) drawFolderMenu();
    return;
  }

  const fragment = document.createDocumentFragment();
  const sections = new Map();
  const zones = new Map();
  for (const [index, tab] of state.tabs.entries()) {
    if (viewFolderId && !isInFolderTree(tab.id, viewFolderId)) continue;
    const entries = visible.filter(item => folderIdOf(item) === tab.id);
    if (!entries.length && (activeType !== 'all' || searchEl.value.trim())) continue;
    const zone = document.createElement('section');
    zone.className = `persona-zone${collapsedSections.has(tab.id) ? ' is-collapsed' : ''}`;
    zone.dataset.tabId = tab.id;
    zone.addEventListener('contextmenu', event => {
      if (event.target.closest('.ct-card')) return;
      showFolderContext(event, tab.id);
    });
    zone.style.setProperty('--i', index);
    zone.innerHTML = `<div class="persona-zone__shadow" aria-hidden="true"></div><div class="persona-zone__body"><div class="persona-zone__bar"><button type="button" class="persona-zone__head" aria-expanded="${!collapsedSections.has(tab.id)}"><span class="persona-zone__badge">${escapeHtml(tab.name)}</span><span class="persona-zone__count">${entries.length}</span></button></div><div class="deskbox-tiles"></div><div class="persona-zone__children"></div></div>`;
    zone.querySelector('.persona-zone__head').addEventListener('click', () => {
      activeFolderId = tab.id;
      if (collapsedSections.has(tab.id)) collapsedSections.delete(tab.id);
      else collapsedSections.add(tab.id);
      render();
    });
    const header = zone.querySelector('.persona-zone__head');
    header.draggable = true;
    header.addEventListener('dragstart', event => {
      draggedTabId = tab.id;
      event.dataTransfer.setData('text/plain', `folder:${tab.id}`);
      event.dataTransfer.effectAllowed = 'move';
    });
    zone.addEventListener('dragover', event => {
      if (!draggedIds.size && !draggedTabId) return;
      event.preventDefault();
      scrollDuringDrag(event);
      zone.classList.add('is-drop-target');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-drop-target'));
    zone.addEventListener('drop', async event => {
      zone.classList.remove('is-drop-target');
      if (draggedTabId) {
        event.preventDefault(); event.stopPropagation();
        const moving = draggedTabId;
        draggedTabId = null;
        if (moving !== tab.id && await runAction('moveTab', { id: moving, parentId: tab.id })) await refresh(undefined, { force: true });
        return;
      }
      if (!draggedIds.size) return;
      event.preventDefault();
      event.stopPropagation();
      const ids = [...draggedIds].filter(id => state.items.find(item => item.id === id && folderIdOf(item) !== tab.id));
      if (ids.length && await runAction('moveToTab', { id: ids[0], ids, tabId: tab.id })) {
        activeFolderId = tab.id;
        await refresh(tab.id, { force: true });
      }
    });
    sections.set(tab.id, zone.querySelector('.deskbox-tiles'));
    zones.set(tab.id, zone);
  }
  for (const tab of state.tabs) {
    const zone = zones.get(tab.id);
    if (!zone) continue;
    const parent = zones.get(tab.parentId);
    if (parent) parent.querySelector('.persona-zone__children').append(zone);
    else fragment.append(zone);
  }
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'ct-empty';
    empty.textContent = 'Чипов пока нет — добавьте файл или текст из буфера';
    (sections.get(activeFolderId) || sections.values().next().value)?.append(empty);
  }
  visible.forEach((item, index) => {
    const card = document.createElement('article');
    card.className = `ct-card tile-card${folderTransition ? ' is-arriving' : ''}${item.id === selectedId ? ' is-active' : ''}${selectedIds.has(item.id) ? ' is-multi-selected' : ''}${cutIds.has(item.id) ? ' is-cut' : ''}`;
    if (folderTransition) card.style.setProperty('--arrival-order', Math.min(index, 10));
    card.draggable = true;
    card.dataset.id = item.id;
    card.dataset.kind = item.kind;
    card.setAttribute('role', 'option');
    card.setAttribute('aria-selected', String(item.id === selectedId));

    let bodyHtml = `<span class="ct-card__icon">${kindIcon(item)}</span>`;
    if (item.kind === 'text' || item.kind === 'link') {
      bodyHtml = `<p class="ct-card__snippet">${escapeHtml(item.text)}</p>`;
    }

    const label = item.kind === 'text' ? item.text.split(/\r?\n/)[0] || item.name : item.name;
    card.innerHTML = `
      <div class="ct-card__head tile-card__top">
        <span class="bp-kind-badge tile-card__tag">${escapeHtml(badgeText(item))}</span>
        <div class="tile-card__actions"><button type="button" class="mini-act" data-card-action="copy" title="Копировать">⧉</button><button type="button" class="mini-act is-del" data-card-action="delete" title="Удалить">×</button></div>
        ${item.pinned ? `<span class="ct-card__pin" title="Закреплён">${icons.pin()}</span>` : ''}
      </div>
      <div class="ct-card__body tile-card__preview">${bodyHtml}</div>
      <div class="ct-card__name tile-card__name" title="${escapeHtml(label)}">${escapeHtml(label)}</div>
    `;
    card.querySelector('[data-card-action="copy"]').addEventListener('click', event => {
      event.stopPropagation();
      performCopy([item.id]);
    });
    card.querySelector('[data-card-action="delete"]').addEventListener('click', event => {
      event.stopPropagation();
      performDelete([item.id]);
    });

    if (item.kind === 'media' || item.kind === 'file') {
      const bodyEl = card.querySelector('.ct-card__body');
      getPreview(item.id).then(url => {
        if (!url || !bodyEl.isConnected) return;
        bodyEl.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(item.name)}"${item.kind === 'file' ? ' class="ct-card__file-icon"' : ''}>`;
      });
    }

    card.addEventListener('click', event => {
      activeFolderId = folderIdOf(item);
      renderFolderStepper();
      if (performance.now() < suppressClickUntil) return;
      if (event.detail > 1) return;
      if (event.shiftKey && visible.length) {
        const anchorId = lastAnchorId || selectedId || item.id;
        const anchorIdx = Math.max(0, visible.findIndex(entry => entry.id === anchorId));
        const from = Math.min(anchorIdx, index);
        const to = Math.max(anchorIdx, index);
        if (!event.ctrlKey && !event.metaKey) selectedIds.clear();
        for (let i = from; i <= to; i++) selectedIds.add(visible[i].id);
        selectedId = item.id;
        syncCardClasses();
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        if (selectedIds.has(item.id)) selectedIds.delete(item.id);
        else {
          if (selectedIds.size === 0 && selectedId && selectedId !== item.id) selectedIds.add(selectedId);
          selectedIds.add(item.id);
        }
        selectedId = item.id;
        lastAnchorId = item.id;
        syncCardClasses();
        return;
      }
      selectedIds.clear();
      selectedId = item.id;
      lastAnchorId = item.id;
      syncCardClasses();
      renderReader(item);
      scroller.ensureCardVisible(card);
    });
    card.addEventListener('dblclick', () => runAction('open', { id: item.id }));
    card.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      if (!selectedIds.has(item.id)) selectedIds.clear();
      selectedId = item.id;
      lastAnchorId = item.id;
      closePopovers();
      ctxState = { itemId: item.id, x: event.clientX, y: event.clientY };
      syncCardClasses();
      drawContextMenu();
    });
    card.addEventListener('dragover', event => {
      if (!draggedIds.size || draggedIds.has(item.id)) return;
      event.preventDefault();
      event.stopPropagation();
      card.classList.add('is-drop-before');
    });
    card.addEventListener('dragleave', () => card.classList.remove('is-drop-before'));
    card.addEventListener('drop', async event => {
      card.classList.remove('is-drop-before');
      if (!draggedIds.size || draggedIds.has(item.id)) return;
      event.preventDefault();
      event.stopPropagation();
      const ids = [...draggedIds];
      for (const id of ids) {
        if (state.items.find(entry => entry.id === id && folderIdOf(entry) !== folderIdOf(item)))
          await runAction('moveToTab', { id, tabId: folderIdOf(item) });
        await runAction('move', { id, before: item.id });
      }
      activeFolderId = folderIdOf(item);
      await refresh(undefined, { force: true });
    });
    attachCardDrag(card, item);
    const tile = document.createElement('div');
    tile.className = 'tile-wrap';
    tile.style.setProperty('--i', index);
    tile.innerHTML = '<div class="tile-back" aria-hidden="true"></div>';
    tile.append(card);
    sections.get(folderIdOf(item))?.append(tile);
  });
  deckEl.appendChild(fragment);
  folderTransition = false;
  scroller.restore(prevScroll);
  deckEl.scrollTop = prevTop;
  animateReflow();

  const current = visible.find(entry => entry.id === selectedId) || visible[0];
  renderReader(current);
  renderSelectionBar();
  if (folderMenuOpen) drawFolderMenu();
  if (ctxState) drawContextMenu();
}

// ---------- Controls & Events ----------
folderPrevBtn.addEventListener('click', () => stepFolder(-1));
folderNextBtn.addEventListener('click', () => stepFolder(1));
navUpBtn.addEventListener('click', () => selectFolder(state.tabs.find(tab => tab.id === viewFolderId)?.parentId || null));
let folderWheelAt = 0;
let folderWheelAcc = 0;
folderStepperEl.addEventListener('wheel', event => {
  event.preventDefault();
  const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  if (!delta) return;
  const now = performance.now();
  if (now - folderWheelAt < 140) return;
  folderWheelAcc += delta;
  if (Math.abs(folderWheelAcc) < 40) return;
  stepFolder(folderWheelAcc > 0 ? 1 : -1);
  folderWheelAcc = 0;
  folderWheelAt = now;
}, { passive: false });
folderValBtn.addEventListener('click', event => {
  event.stopPropagation();
  const next = !folderMenuOpen;
  closePopovers();
  folderMenuOpen = next;
  folderStepperEl.classList.toggle('is-open', next);
  folderValBtn.setAttribute('aria-expanded', String(next));
  drawFolderMenu();
});

captureBtn.addEventListener('click', async () => {
  if (await runAction('capture', { tabId: activeFolderId }, 'Добавлено из буфера')) await refresh(undefined, { force: true });
});
closeBtn.addEventListener('click', () => {
  host.close();
});
document.getElementById('btn-minimize').addEventListener('click', () => host.minimize());
document.getElementById('btn-maximize').addEventListener('click', () => host.maximize());
openFolderBtn.title = 'Открыть все папки в Проводнике';
openFolderBtn.setAttribute('aria-label', 'Открыть все папки в Проводнике');
openFolderBtn.addEventListener('click', () => runAction('folder', { all: true }));
createFolderBtn.addEventListener('click', event => {
  event.stopPropagation();
  editFolderDialog(viewFolderId);
});

searchEl.addEventListener('input', () => {
  searchClearEl.hidden = !searchEl.value;
  render();
});
searchClearEl.addEventListener('click', () => {
  searchEl.value = '';
  searchClearEl.hidden = true;
  render();
  searchEl.focus();
});

typesEl.addEventListener('wheel', event => {
  if (typesEl.scrollWidth <= typesEl.clientWidth) return;
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  event.preventDefault();
  typesEl.scrollLeft += event.deltaY;
}, { passive: false });

// External drop zone
const dropVeil = document.createElement('div');
dropVeil.className = 'bp-dropveil';
dropVeil.hidden = true;
shell.appendChild(dropVeil);
let dropDepth = 0;
let dropTargetId = null;

function hasDropPayload(dt) {
  return Array.from(dt?.types || []).some(t => ['Files', 'text/plain', 'text/uri-list'].includes(t));
}

function updateDropVeil(copyMode) {
  const folder = escapeHtml(state.tabs.find(tab => tab.id === dropTargetId)?.name || 'Все папки');
  dropVeil.innerHTML = copyMode
    ? `<strong>Скопировать в «${folder}»</strong><small>Исходные файлы останутся на месте</small>`
    : `<strong>Переместить в «${folder}»</strong><small>Удерживай Ctrl для копирования</small>`;
}

shell.addEventListener('dragenter', event => {
  if (nativeDragging || draggedIds.size || draggedTabId || !hasDropPayload(event.dataTransfer)) return;
  event.preventDefault();
  dropDepth += 1;
  updateDropVeil(event.ctrlKey || event.metaKey);
  dropVeil.hidden = false;
});
shell.addEventListener('dragover', event => {
  scrollDuringDrag(event);
  if (nativeDragging || draggedIds.size || draggedTabId || !hasDropPayload(event.dataTransfer)) return;
  event.preventDefault();
  const copyMode = event.ctrlKey || event.metaKey;
  dropTargetId = event.target.closest('.persona-zone')?.dataset.tabId || null;
  deckEl.querySelectorAll('.persona-zone.is-drop-target').forEach(zone => zone.classList.remove('is-drop-target'));
  if (dropTargetId) deckEl.querySelector(`.persona-zone[data-tab-id="${CSS.escape(dropTargetId)}"]`)?.classList.add('is-drop-target');
  event.dataTransfer.dropEffect = copyMode ? 'copy' : 'move';
  updateDropVeil(copyMode);
});
shell.addEventListener('dragleave', event => {
  if (event.relatedTarget && shell.contains(event.relatedTarget)) return;
  const bounds = shell.getBoundingClientRect();
  if (event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom) return;
  dropDepth = 0;
  dropVeil.hidden = true;
  dropTargetId = null;
  stopDragScroll();
});
shell.addEventListener('drop', event => {
  stopDragScroll();
  event.preventDefault();
  dropDepth = 0;
  dropVeil.hidden = true;
  if (nativeDragging || draggedIds.size || draggedTabId) return;
  const targetFolderId = event.target.closest('.persona-zone')?.dataset.tabId || dropTargetId || activeFolderId;
  deckEl.querySelectorAll('.persona-zone.is-drop-target').forEach(zone => zone.classList.remove('is-drop-target'));
  dropTargetId = null;
  const files = Array.from(event.dataTransfer?.files || [], f => host.pathForFile(f)).filter(Boolean);
  const text = event.dataTransfer?.getData('text/plain') || event.dataTransfer?.getData('text/uri-list');
  const move = !(event.ctrlKey || event.metaKey);
  importInput(files.length ? { files } : { text }, move, targetFolderId);
});
deckEl.addEventListener('dragover', event => {
  if (draggedTabId && !event.target.closest('.persona-zone')) event.preventDefault();
});
deckEl.addEventListener('drop', async event => {
  if (!draggedTabId || event.target.closest('.persona-zone')) return;
  event.preventDefault();
  event.stopPropagation();
  const moving = draggedTabId;
  draggedTabId = null;
  if (await runAction('moveTab', { id: moving, parentId: null })) await refresh(undefined, { force: true });
});
document.addEventListener('dragover', event => {
  if (nativeDragging) return;
  event.preventDefault();
});
document.addEventListener('drop', event => {
  stopDragScroll();
  if (nativeDragging) return;
  event.preventDefault();
});

document.addEventListener('paste', async event => {
  if (event.target?.closest?.('input, textarea, [contenteditable]')) return;
  event.preventDefault();
  const files = Array.from(event.clipboardData?.files || [], f => host.pathForFile(f)).filter(Boolean);
  const text = event.clipboardData?.getData('text/plain') || event.clipboardData?.getData('text/uri-list');
  if (files.length || text?.trim()) await importInput(files.length ? { files } : { text }, false);
  else if (await runAction('paste', { tabId: activeFolderId }, 'Добавлено из буфера')) await refresh(undefined, { force: true });
});

document.addEventListener('click', event => {
  if (event.target.closest('.ct-popover, .ct-folder-stepper .bp-stepper__val')) return;
  if (folderMenuOpen || ctxState || renamingItemId || folderContextId) closePopovers();
});

document.addEventListener('keydown', async event => {
  if (event.key === 'Escape') {
    if (folderMenuOpen || ctxState || renamingItemId || folderContextId) { closePopovers(); return; }
    if (readerOpen) { readerOpen = false; render(); return; }
    if (selectedIds.size || cutIds.size) {
      selectedIds.clear();
      cutIds.clear();
      syncCardClasses();
      return;
    }
  }
  if (event.target?.closest?.('input, textarea, [contenteditable]')) return;
  const inButton = Boolean(event.target?.closest?.('button'));
  const visible = visibleItems();
  const idx = visible.findIndex(entry => entry.id === selectedId);
  const current = idx >= 0 ? visible[idx] : null;
  if ((event.ctrlKey || event.metaKey) && event.code === 'KeyA' && visible.length) {
    event.preventDefault();
    selectedIds.clear();
    for (const entry of visible) selectedIds.add(entry.id);
    if (!selectedId && visible[0]) selectedId = visible[0].id;
    syncCardClasses();
  } else if ((event.ctrlKey || event.metaKey) && event.code === 'KeyX' && (selectedIds.size || current)) {
    event.preventDefault();
    await performCut(activeSelectionIds(current?.id));
  } else if ((event.ctrlKey || event.metaKey) && event.code === 'KeyC' && (selectedIds.size || current)) {
    event.preventDefault();
    await performCopy(activeSelectionIds(current?.id));
  } else if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ' && lastUndoId && Date.now() < lastUndoExpires) {
    event.preventDefault();
    await triggerUndo(lastUndoId);
  } else if (event.key === 'F2' && current) {
    event.preventDefault();
    openRename(current);
  } else if (event.code === 'Space' && current && !inButton) {
    event.preventDefault();
    readerOpen = !readerOpen;
    render();
  } else if (event.key === 'Enter' && current && !inButton) {
    event.preventDefault();
    await takeItem(current);
  } else if (event.key === 'Delete' && (selectedIds.size || current)) {
    event.preventDefault();
    await performDelete(activeSelectionIds(current?.id));
  } else if (!inButton && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) && visible.length) {
    const isGrid = getComputedStyle(deckEl).display === 'grid';
    const columns = isGrid ? getComputedStyle(deckEl).gridTemplateColumns.split(' ').length : 1;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    if (step === 0) return;
    event.preventDefault();
    const cur = idx < 0 ? 0 : idx;
    const nextIdx = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : Math.max(0, Math.min(visible.length - 1, cur + step));
    selectedId = visible[nextIdx].id;
    lastAnchorId = selectedId;
    selectedIds.clear();
    syncCardClasses();
    const card = deckEl.querySelector(`.ct-card[data-id="${CSS.escape(selectedId)}"]`);
    if (readerOpen) renderReader(visible[nextIdx]);
    scroller.ensureCardVisible(card);
  }
});

// Window corner resize
const MIN_WIN_W = 680;
const MIN_WIN_H = 440;
const MAX_WIN_W = 1600;
const MAX_WIN_H = 1000;

function clampWinSize(w, h) {
  return {
    width: Math.max(MIN_WIN_W, Math.min(MAX_WIN_W, Math.round(w))),
    height: Math.max(MIN_WIN_H, Math.min(MAX_WIN_H, Math.round(h))),
  };
}

resizeHandleEl.addEventListener('pointerdown', event => {
  event.preventDefault();
  event.stopPropagation();
  closePopovers();
  const startX = event.screenX;
  const startY = event.screenY;
  const startW = window.outerWidth;
  const startH = window.outerHeight;
  shell.classList.add('is-resizing');
  resizeHandleEl.setPointerCapture(event.pointerId);

  const onMove = moveEvt => {
    const next = clampWinSize(startW + (moveEvt.screenX - startX), startH + (moveEvt.screenY - startY));
    host.resize(next);
  };
  const onUp = () => {
    shell.classList.remove('is-resizing');
    resizeHandleEl.removeEventListener('pointermove', onMove);
    resizeHandleEl.removeEventListener('pointerup', onUp);
    resizeHandleEl.removeEventListener('pointercancel', onUp);
  };
  resizeHandleEl.addEventListener('pointermove', onMove);
  resizeHandleEl.addEventListener('pointerup', onUp);
  resizeHandleEl.addEventListener('pointercancel', onUp);
});

resizeHandleEl.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const step = event.shiftKey ? 40 : 12;
  const dw = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
  const dh = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
  host.resize(clampWinSize(window.outerWidth + dw, window.outerHeight + dh));
});

window.addEventListener('resize', () => {
  if (folderMenuOpen || ctxState || renamingItemId) closePopovers();
});

async function triggerUndo(undoId) {
  lastUndoId = null;
  lastUndoExpires = 0;
  const res = await runAction('undoDrag', { undoId });
  if (!res) return;
  await refresh(undefined, { force: true });
  showToast(shell, res.count > 1 ? `Возвращено: ${res.count}` : 'Возвращено в рюкзак');
}

host.onChanged(() => refresh());
let lastRightClick = null;
shell.addEventListener('contextmenu', event => {
  if (event.target.closest('.ct-card, .ct-popover, button, input')) return;
  event.preventDefault();
  createParentId = null;
  closePopovers();
  folderMenuOpen = true;
  drawFolderMenu();
  const input = folderMenuEl.querySelector('[data-fm="add-form"] input');
  if (input) { input.focus(); input.select(); }
});
window.addEventListener('focus', () => refresh());
window.addEventListener('blur', () => { if (!nativeDragging) pointerDownOnCard = false; });
host.onError(message => showToast(shell, message, true));
host.onUndoReady?.(info => {
  if (!info?.undoId) return;
  lastUndoId = info.undoId;
  lastUndoExpires = Date.now() + (info.ttl || 5000);
  const label = info.count > 1 ? `Вынесено: ${info.count}` : `Вынесено: ${info.name}`;
  showToast(shell, label, {
    duration: info.ttl || 5000,
    actionLabel: 'Отменить',
    onAction: () => triggerUndo(info.undoId),
  });
});
host.onDragDone(effect => {
  nativeDragging = false;
  pointerDownOnCard = false;
  pendingRefresh = false;
  clearCardDragStyles();
  lastDraggedCard?.classList.remove('is-grabbed');
  lastDraggedCard = null;
  if (effect === 'move') {
    for (const id of draggedIds) {
      selectedIds.delete(id);
      cutIds.delete(id);
    }
    draggedIds.clear();
    refresh(undefined, { force: true });
    return;
  }
  draggedIds.clear();
  refresh();
});

refresh(undefined, { force: true });

function revealWindow() {
  if (!document.hidden) windowArrival(shell,{sound:false});
}
document.addEventListener('visibilitychange',revealWindow);
revealWindow();
