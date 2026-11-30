import { icons, kindIcon, badgeText, formatBytes, formatDate, escapeHtml, showToast } from './backpack-ui.js';
import { renderFolderMenu, renderContextMenu } from './backpack-popovers.js';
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
const folderMenuEl = document.getElementById('ct-folder-menu');
const ctxMenuEl = document.getElementById('ct-ctx-menu');
const resizeHandleEl = document.getElementById('ct-resize-handle');

const scroller = createDeckScroller({
  deckWrapEl: deckEl.parentElement,
  deckEl,
  leftBtn: scrollLeftBtn,
  rightBtn: scrollRightBtn,
  isReaderOpen: () => readerOpen,
});

folderPrevBtn.innerHTML = icons.chevLeft();
folderNextBtn.innerHTML = icons.chevRight();
addFileBtn.innerHTML = icons.plus();
captureBtn.innerHTML = icons.clipboard();
closeBtn.innerHTML = icons.close();
document.getElementById('ct-search-icon').innerHTML = icons.search();
scrollLeftBtn.innerHTML = icons.chevLeft();
scrollRightBtn.innerHTML = icons.chevRight();

let state = { tabs: [], items: [] };
let activeFolderId = null;
let activeType = 'all';
let selectedId = null;
let readerOpen = false;
let folderMenuOpen = false;
let editingFolderId = null;
let ctxState = null;
let ctxFoldersOpen = false;
let nativeDragging = false;
let dragState = null;
let suppressClickUntil = 0;
let refreshVersion = 0;
const previews = new Map();

function folderIdOf(item) {
  return item.tabId || state.tabs[0]?.id || null;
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

function closePopovers() {
  folderMenuOpen = false;
  editingFolderId = null;
  ctxState = null;
  ctxFoldersOpen = false;
  folderMenuEl.hidden = true;
  ctxMenuEl.hidden = true;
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
    if (res.items?.[0]?.id) selectedId = res.items[0].id;
    await refresh();
    showToast(shell, `+${res.items?.length || 1}`);
  } catch (error) {
    showToast(shell, error.message || String(error), true);
  }
}

async function refresh(preferredTabId) {
  const version = ++refreshVersion;
  try {
    const next = await host.state();
    if (version !== refreshVersion || !next?.items) return;
    state = next;
    document.documentElement.dataset.motion = state.motion || 'auto';
    const validTab = state.tabs.some(t => t.id === (preferredTabId || activeFolderId));
    activeFolderId = (preferredTabId && state.tabs.some(t => t.id === preferredTabId) && preferredTabId)
      || (validTab && activeFolderId)
      || state.tabs[0]?.id || null;
    const ids = new Set(state.items.map(item => item.id));
    for (const id of previews.keys()) if (!ids.has(id)) previews.delete(id);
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
  activeFolderId = id;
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

function renderReader(item) {
  if (!readerOpen || !item) {
    readerEl.hidden = true;
    readerEl.replaceChildren();
    return;
  }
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
  readerEl.querySelector('[data-reader="copy"]').addEventListener('click', () => runAction('copy', { id: item.id }, 'Скопировано'));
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
        await refresh();
      }
    },
    onDeleteFolder: async (id, hadItems) => {
      const res = await runAction('deleteTab', { id }, hadItems ? 'Папка удалена, чипы перенесены' : 'Папка удалена');
      if (!res) return;
      if (activeFolderId === id) activeFolderId = res.fallbackTabId;
      await refresh(activeFolderId);
    },
    onCreateFolder: async name => {
      const clean = name.trim();
      if (!clean) return;
      const res = await runAction('createTab', { name: clean });
      if (!res?.tab) return;
      closePopovers();
      await refresh(res.tab.id);
      showToast(shell, `Папка «${res.tab.name}»`);
    },
  });
}

function drawContextMenu() {
  const item = ctxState ? state.items.find(entry => entry.id === ctxState.itemId) : null;
  if (!item) ctxState = null;
  renderContextMenu({
    shell,
    ctxMenuEl,
    item,
    tabs: state.tabs,
    ctxState,
    ctxFoldersOpen,
    onToggleFolders: () => { ctxFoldersOpen = !ctxFoldersOpen; drawContextMenu(); },
    onMoveToFolder: async (chipId, targetId, same) => {
      if (same) { closePopovers(); return; }
      const target = state.tabs.find(t => t.id === targetId);
      if (await runAction('moveToTab', { id: chipId, tabId: targetId }, target ? `→ ${target.name}` : '')) {
        closePopovers();
        readerOpen = false;
        await refresh();
      }
    },
    onAction: async (name, targetItem) => {
      if (name === 'take') await takeItem(targetItem);
      else if (name === 'peek') {
        selectedId = targetItem.id;
        readerOpen = true;
        closePopovers();
        render();
      } else if (name === 'copy') {
        await runAction('copy', { id: targetItem.id }, 'Скопировано');
        closePopovers();
      } else if (name === 'open') {
        await runAction('open', { id: targetItem.id });
        closePopovers();
      } else if (name === 'pin') {
        await runAction('pin', { id: targetItem.id });
        closePopovers();
        await refresh();
      } else if (name === 'del') {
        await runAction('delete', { id: targetItem.id });
        closePopovers();
        await refresh();
      }
    },
  });
}

function attachCardDrag(card, item) {
  card.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    dragState = {
      itemId: item.id,
      card,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      copy: event.ctrlKey || event.metaKey,
      active: false,
    };
  });
}

function clearCardDragStyles() {
  for (const el of deckEl.querySelectorAll('.ct-card')) {
    el.classList.remove('is-dragging', 'is-drop-before');
  }
}

document.addEventListener('pointermove', event => {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  if (!dragState.active) {
    if (Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY) <= 6) return;
    dragState.active = true;
    suppressClickUntil = performance.now() + 300;
    dragState.card.classList.add('is-dragging');
    try { dragState.card.setPointerCapture(dragState.pointerId); } catch {}
  }

  const rect = shell.getBoundingClientRect();
  const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  if (outside && (event.buttons & 1) === 1) {
    const { itemId, card, pointerId, copy } = dragState;
    dragState = null;
    clearCardDragStyles();
    try { if (card.hasPointerCapture(pointerId)) card.releasePointerCapture(pointerId); } catch {}
    nativeDragging = true;
    card.classList.add('is-dragging');
    host.drag({ ids: [itemId], copy: copy || event.ctrlKey || event.metaKey });
    return;
  }

  for (const el of deckEl.querySelectorAll('.ct-card.is-drop-before')) el.classList.remove('is-drop-before');
  const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('.ct-card');
  if (over && over.dataset.id !== dragState.itemId) over.classList.add('is-drop-before');
});

async function finishCardDrag(event) {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const current = dragState;
  dragState = null;
  if (!current.active) return;
  try { if (current.card.hasPointerCapture(current.pointerId)) current.card.releasePointerCapture(current.pointerId); } catch {}
  const over = event.type === 'pointerup'
    ? document.elementFromPoint(event.clientX, event.clientY)?.closest('.ct-card')
    : null;
  clearCardDragStyles();
  if (over && over.dataset.id && over.dataset.id !== current.itemId) {
    await runAction('move', { id: current.itemId, before: over.dataset.id });
    await refresh();
  }
}

document.addEventListener('pointerup', finishCardDrag);
document.addEventListener('pointercancel', finishCardDrag);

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

  const prevScroll = deckEl.scrollLeft;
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
  visible.forEach(item => {
    const card = document.createElement('article');
    card.className = `ct-card${item.id === selectedId ? ' is-active' : ''}`;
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

    if (item.kind === 'media') {
      const bodyEl = card.querySelector('.ct-card__body');
      getPreview(item.id).then(url => {
        if (!url || !bodyEl.isConnected) return;
        bodyEl.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(item.name)}">`;
      });
    }

    card.addEventListener('click', () => {
      if (performance.now() < suppressClickUntil) return;
      selectedId = item.id;
      render();
      scroller.ensureCardVisible(deckEl.querySelector(`.ct-card[data-id="${CSS.escape(item.id)}"]`));
    });
    card.addEventListener('dblclick', () => {
      selectedId = item.id;
      readerOpen = true;
      render();
    });
    card.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      selectedId = item.id;
      closePopovers();
      ctxState = { itemId: item.id, x: event.clientX, y: event.clientY };
      render();
      drawContextMenu();
    });
    attachCardDrag(card, item);
    fragment.appendChild(card);
  });
  deckEl.appendChild(fragment);
  scroller.restore(prevScroll);

  const current = visible.find(entry => entry.id === selectedId) || visible[0];
  renderReader(current);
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
  if (await runAction('capture', { tabId: activeFolderId }, 'Добавлено из буфера')) await refresh();
});
closeBtn.addEventListener('click', () => host.close());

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
dropVeil.textContent = '+ Закинуть файл в чип';
shell.appendChild(dropVeil);
let dropDepth = 0;

function hasDropPayload(dt) {
  return Array.from(dt?.types || []).some(t => ['Files', 'text/plain', 'text/uri-list'].includes(t));
}

shell.addEventListener('dragenter', event => {
  if (nativeDragging || !hasDropPayload(event.dataTransfer)) return;
  event.preventDefault();
  dropDepth += 1;
  dropVeil.hidden = false;
});
shell.addEventListener('dragover', event => {
  if (nativeDragging || !hasDropPayload(event.dataTransfer)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = event.ctrlKey || event.metaKey ? 'copy' : 'move';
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
document.addEventListener('dragover', event => event.preventDefault());
document.addEventListener('drop', event => event.preventDefault());

document.addEventListener('paste', async event => {
  if (event.target.closest('input, textarea, [contenteditable]')) return;
  event.preventDefault();
  const files = Array.from(event.clipboardData?.files || [], f => host.pathForFile(f)).filter(Boolean);
  const text = event.clipboardData?.getData('text/plain') || event.clipboardData?.getData('text/uri-list');
  if (files.length || text?.trim()) await importInput(files.length ? { files } : { text }, false);
  else if (await runAction('paste', { tabId: activeFolderId }, 'Добавлено из буфера')) await refresh();
});

document.addEventListener('click', event => {
  if (event.target.closest('.ct-popover, .ct-folder-stepper .bp-stepper__val')) return;
  if (folderMenuOpen || ctxState) closePopovers();
});

document.addEventListener('keydown', async event => {
  if (event.key === 'Escape') {
    if (folderMenuOpen || ctxState) { closePopovers(); return; }
    if (readerOpen) { readerOpen = false; render(); return; }
  }
  if (event.target.closest('input, textarea, button')) return;
  const visible = visibleItems();
  const idx = visible.findIndex(entry => entry.id === selectedId);
  const current = idx >= 0 ? visible[idx] : null;
  if (event.code === 'Space' && current) {
    event.preventDefault();
    readerOpen = !readerOpen;
    render();
  } else if (event.key === 'Enter' && current) {
    event.preventDefault();
    await takeItem(current);
  } else if (event.key === 'Delete' && current) {
    event.preventDefault();
    if (await runAction('delete', { id: current.id })) await refresh();
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && current) {
    event.preventDefault();
    await runAction('copy', { id: current.id }, 'Скопировано');
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) && visible.length) {
    const isGrid = getComputedStyle(deckEl).display === 'grid';
    const step = { ArrowLeft: -(isGrid ? 2 : 1), ArrowRight: isGrid ? 2 : 1, ArrowUp: isGrid ? -1 : 0, ArrowDown: isGrid ? 1 : 0 }[event.key];
    if (step === 0) return;
    event.preventDefault();
    const cur = idx < 0 ? 0 : idx;
    const nextIdx = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : Math.max(0, Math.min(visible.length - 1, cur + step));
    selectedId = visible[nextIdx].id;
    render();
    scroller.ensureCardVisible(deckEl.querySelector(`.ct-card[data-id="${CSS.escape(selectedId)}"]`));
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
  if (folderMenuOpen || ctxState) closePopovers();
});

host.onChanged(() => refresh());
host.onError(message => showToast(shell, message, true));
host.onDragDone(() => {
  nativeDragging = false;
  clearCardDragStyles();
});

refresh();
