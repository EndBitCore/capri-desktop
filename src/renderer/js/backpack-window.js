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

const shell = document.getElementById('ct-shell');
const countEl = document.getElementById('ct-count');
const folderStepperEl = document.getElementById('ct-folder-stepper');
const folderPrevBtn = folderStepperEl.querySelector('[data-step="prev"]');
const folderNextBtn = folderStepperEl.querySelector('[data-step="next"]');
const folderValBtn = folderStepperEl.querySelector('.bp-stepper__val');
const folderPipsEl = folderStepperEl.querySelector('.bp-stepper__pips');
const openFolderBtn = document.getElementById('ct-open-folder');
const pinTopBtn = document.getElementById('ct-pin-top');
const addFileBtn = document.getElementById('ct-add-file');
const captureBtn = document.getElementById('ct-capture');
const closeBtn = document.getElementById('ct-close');
const searchEl = document.getElementById('ct-search');
const searchClearEl = document.getElementById('ct-search-clear');
const typesEl = document.getElementById('ct-types');
const deckEl = document.getElementById('ct-deck');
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
pinTopBtn.innerHTML = icons.pinTop();
addFileBtn.innerHTML = icons.plus();
captureBtn.innerHTML = icons.clipboard();
closeBtn.innerHTML = icons.close();
document.getElementById('ct-search-icon').innerHTML = icons.search();
scrollLeftBtn.innerHTML = icons.chevLeft();
scrollRightBtn.innerHTML = icons.chevRight();

let state = { tabs: [], items: [], alwaysOnTop: true };
let activeFolderId = new URLSearchParams(location.search).get('tab');
let activeType = 'all';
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
  const filtered = folderItems().filter(item => {
    if (!matchesKind(item, activeType)) return false;
    if (!query) return true;
    return [item.name, item.text, ...(item.tags || [])].some(v => v?.toLocaleLowerCase().includes(query));
  });
  return filtered.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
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
  return `${next.alwaysOnTop !== false ? 1 : 0}#${next.motion || 'auto'}#${tabs}#${items}`;
}

function updatePinTopButton() {
  const pinned = state.alwaysOnTop !== false;
  pinTopBtn.classList.toggle('is-pinned', pinned);
  pinTopBtn.setAttribute('aria-pressed', String(pinned));
  pinTopBtn.title = pinned ? 'Поверх всех окон (вкл.)' : 'Поверх всех окон (выкл.)';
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

async function importInput(input, move = false) {
  if (!input.files?.length && !input.text?.trim()) return;
  try {
    const res = await host.add({ ...input, tabId: activeFolderId, move });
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
    updatePinTopButton();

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
  if (!state.tabs.length) return;
  const idx = Math.max(0, state.tabs.findIndex(f => f.id === activeFolderId));
  selectFolder(state.tabs[(idx + delta + state.tabs.length) % state.tabs.length].id);
}

function selectFolder(id) {
  if (id !== activeFolderId) folderTransition = true;
  activeFolderId = id;
  selectedIds.clear();
  readerOpen = false;
  closePopovers();
  folderValBtn.classList.remove('is-step');
  void folderValBtn.offsetWidth;
  folderValBtn.classList.add('is-step');
  scroller.reset();
  render();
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
  folderValBtn.textContent = current ? current.name : 'Папка';
  folderPipsEl.innerHTML = state.tabs
    .map(f => `<i class="${f.id === activeFolderId ? 'is-on' : ''}"></i>`)
    .join('');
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
    btn.className = `ct-type-pill${activeType === t.value ? ' is-active' : ''}`;
    btn.setAttribute('aria-pressed', String(activeType === t.value));
    btn.innerHTML = `<span>${t.label}</span><span class="ct-type-pill__count">${counts[t.value]}</span>`;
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
      const res = await runAction('createTab', { name: clean });
      if (!res?.tab) return;
      closePopovers();
      await refresh(undefined, { force: true });
      showToast(shell, `Папка «${res.tab.name}»`);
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
    nativeDragging = true;
    event.preventDefault();
    host.drag({ ids: [...draggedIds], icon: card.querySelector('img')?.src, copy: event.ctrlKey });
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
  if (!nativeDragging) return;
  host.finishDrag({ effect: event.dataTransfer?.dropEffect || 'none', copy: event.ctrlKey });
});
document.addEventListener('keydown', event => {
  if (nativeDragging && event.key === 'Escape') host.finishDrag({ effect: 'none' });
});

function clearCardDragStyles() {
  for (const el of deckEl.querySelectorAll('.ct-card')) {
    el.classList.remove('is-dragging', 'is-drop-before', 'is-grabbed');
  }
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
  const itemsInFolder = folderItems();
  renderTypePills(itemsInFolder);
  countEl.textContent = `${itemsInFolder.length} ЧИП.`;

  const visible = visibleItems();
  if (!visible.some(entry => entry.id === selectedId)) {
    selectedId = visible[0]?.id || null;
    readerOpen = false;
  }

  const prevScroll = deckEl.scrollLeft, prevTop = deckEl.scrollTop;
  deckEl.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'ct-empty';
    if (itemsInFolder.length && (activeType !== 'all' || searchEl.value.trim())) {
      empty.innerHTML = '<span>Нет совпадений</span><button type="button" class="bp-btn">Показать всё</button>';
      empty.querySelector('button').addEventListener('click', () => {
        activeType = 'all';
        searchEl.value = '';
        searchClearEl.hidden = true;
        render();
      });
    } else {
      empty.textContent = 'Папка пуста — закинь файл';
    }
    deckEl.appendChild(empty);
    scroller.reset();
    renderReader(null);
    if (folderMenuOpen) drawFolderMenu();
    return;
  }

  const fragment = document.createDocumentFragment();
  visible.forEach((item, index) => {
    const card = document.createElement('article');
    card.className = `ct-card${folderTransition ? ' is-arriving' : ''}${item.id === selectedId ? ' is-active' : ''}${selectedIds.has(item.id) ? ' is-multi-selected' : ''}${cutIds.has(item.id) ? ' is-cut' : ''}`;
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
      <div class="ct-card__head">
        <span class="bp-kind-badge">${escapeHtml(badgeText(item))}</span>
        ${item.pinned ? `<span class="ct-card__pin" title="Закреплён">${icons.pin()}</span>` : ''}
      </div>
      <div class="ct-card__body">${bodyHtml}</div>
      <div class="ct-card__name" title="${escapeHtml(label)}">${escapeHtml(label)}</div>
    `;

    if (item.kind === 'media' || item.kind === 'file') {
      const bodyEl = card.querySelector('.ct-card__body');
      getPreview(item.id).then(url => {
        if (!url || !bodyEl.isConnected) return;
        bodyEl.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(item.name)}"${item.kind === 'file' ? ' class="ct-card__file-icon"' : ''}>`;
      });
    }

    card.addEventListener('click', event => {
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
    attachCardDrag(card, item);
    fragment.appendChild(card);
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

pinTopBtn.addEventListener('click', async () => {
  const res = await runAction('togglePinTop');
  if (!res) return;
  state.alwaysOnTop = Boolean(res.alwaysOnTop);
  updatePinTopButton();
  showToast(shell, state.alwaysOnTop ? 'Поверх всех окон' : 'Обычный режим');
});

addFileBtn.addEventListener('click', async () => {
  const paths = await host.pickFiles();
  if (paths?.length) await importInput({ files: paths }, false);
});
addFileBtn.addEventListener('contextmenu', async event => {
  event.preventDefault();
  const paths = await host.pickFolder();
  if (paths?.length) await importInput({ files: paths }, false);
});
captureBtn.addEventListener('click', async () => {
  if (await runAction('capture', { tabId: activeFolderId }, 'Добавлено из буфера')) await refresh(undefined, { force: true });
});
closeBtn.addEventListener('click', () => {
  const animation = shell.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150 });
  animation.finished.finally(() => host.close());
});
openFolderBtn.addEventListener('click', () => runAction('folder', { tabId: activeFolderId }));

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

function hasDropPayload(dt) {
  return Array.from(dt?.types || []).some(t => ['Files', 'text/plain', 'text/uri-list'].includes(t));
}

function updateDropVeil(copyMode) {
  const folder = escapeHtml(activeFolderName());
  dropVeil.innerHTML = copyMode
    ? `<strong>Скопировать в «${folder}»</strong><small>Исходные файлы останутся на месте</small>`
    : `<strong>Переместить в «${folder}»</strong><small>Удерживай Ctrl для копирования</small>`;
}

shell.addEventListener('dragenter', event => {
  if (nativeDragging || !hasDropPayload(event.dataTransfer)) return;
  event.preventDefault();
  dropDepth += 1;
  updateDropVeil(event.ctrlKey || event.metaKey);
  dropVeil.hidden = false;
});
shell.addEventListener('dragover', event => {
  if (nativeDragging || !hasDropPayload(event.dataTransfer)) return;
  event.preventDefault();
  const copyMode = event.ctrlKey || event.metaKey;
  event.dataTransfer.dropEffect = copyMode ? 'copy' : 'move';
  updateDropVeil(copyMode);
});
shell.addEventListener('dragleave', () => {
  dropDepth = Math.max(0, dropDepth - 1);
  if (dropDepth === 0) dropVeil.hidden = true;
});
shell.addEventListener('drop', event => {
  event.preventDefault();
  dropDepth = 0;
  dropVeil.hidden = true;
  if (nativeDragging) return;
  const files = Array.from(event.dataTransfer?.files || [], f => host.pathForFile(f)).filter(Boolean);
  const text = event.dataTransfer?.getData('text/plain') || event.dataTransfer?.getData('text/uri-list');
  const move = !(event.ctrlKey || event.metaKey);
  importInput(files.length ? { files } : { text }, move);
});
document.addEventListener('dragover', event => {
  if (nativeDragging) return;
  event.preventDefault();
});
document.addEventListener('drop', event => {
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
  if (folderMenuOpen || ctxState || renamingItemId) closePopovers();
});

document.addEventListener('keydown', async event => {
  if (event.key === 'Escape') {
    if (folderMenuOpen || ctxState || renamingItemId) { closePopovers(); return; }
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
const MIN_WIN_W = 394;
const MIN_WIN_H = 224;
const MAX_WIN_W = 794;
const MAX_WIN_H = 454;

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
  const now = performance.now();
  if (lastRightClick && now - lastRightClick.at < 440 && Math.hypot(event.clientX - lastRightClick.x, event.clientY - lastRightClick.y) < 12) {
    lastRightClick = null;
    host.toggle();
  } else lastRightClick = { at: now, x: event.clientX, y: event.clientY };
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
