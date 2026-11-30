const host = window.chip;
const byId = id => document.getElementById(id);
const tabs = byId('tabs');
const files = byId('files');
const surface = byId('surface');
const search = byId('search');
const sort = byId('sort');
const kind = byId('kind');
const status = byId('status');
const context = byId('context');
const dialog = byId('name-dialog');
const nameInput = byId('entry-name');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
const icons = new Map();
const selection = new Set();
let state = { items: [], tabs: [] };
let visible = [];
let currentTab;
let anchor = -1;
let activeRow = -1;
let requestVersion = 0;
let dragging = false;
let statusTimer;

function node(tag, label, className) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  if (className) element.className = className;
  return element;
}

function button(label, run, className) {
  const element = node('button', label, className);
  element.type = 'button';
  element.addEventListener('click', run);
  return element;
}

function showStatus(message, error = false) {
  clearTimeout(statusTimer);
  status.classList.toggle('is-error', error);
  status.textContent = message;
  if (!error) statusTimer = setTimeout(paintStatus, 2800);
}

function paintStatus() {
  status.classList.remove('is-error');
  status.textContent = selection.size ? `Выбрано: ${selection.size} из ${visible.length}` : `Объектов: ${visible.length}`;
}

async function perform(run, message) {
  try {
    const result = await run();
    if (result?.ok === false && !result.cancelled) throw new Error(result.error || 'Операция не выполнена.');
    if (message && !result?.cancelled) showStatus(message);
    return result;
  } catch (error) {
    showStatus(error.message || String(error), true);
    return null;
  }
}

function action(name, input, message) {
  return perform(() => host.action(name, input), message);
}

function folder(item) {
  return item.directory || item.kind === 'folder' || item.kind === 'directory';
}

function extension(item) {
  return item.name.match(/\.([^./\\]{1,6})$/)?.[1]?.toUpperCase() || '';
}

function kindLabel(item) {
  if (folder(item)) return 'Папка';
  if (item.kind === 'link') return 'Ссылка';
  if (extension(item) === 'LNK') return 'Ярлык';
  return extension(item) || 'Файл';
}

function comparator(a, b) {
  const byName = () => collator.compare(a.name, b.name);
  return Number(folder(b)) - Number(folder(a)) ||
    (sort.value === 'kind' ? collator.compare(kindLabel(a), kindLabel(b)) :
      sort.value === 'bytes' ? (b.bytes || 0) - (a.bytes || 0) :
      sort.value === 'recent' ? (b.created || 0) - (a.created || 0) : 0) || byName();
}

function paintSelection() {
  for (const tile of files.children) tile.setAttribute('aria-selected', String(selection.has(tile.dataset.id)));
  if (files.children[activeRow]) files.setAttribute('aria-activedescendant', files.children[activeRow].id);
  else files.removeAttribute('aria-activedescendant');
  paintStatus();
}

function choose(index, event = {}) {
  if (!visible[index]) return;
  const toggle = event.ctrlKey || event.metaKey;
  if (event.shiftKey && anchor >= 0) {
    if (!toggle) selection.clear();
    for (let i = Math.min(anchor, index); i <= Math.max(anchor, index); ++i) selection.add(visible[i].id);
  } else {
    const alreadySelected = selection.has(visible[index].id);
    if (!toggle) selection.clear();
    if (toggle && alreadySelected) selection.delete(visible[index].id);
    else selection.add(visible[index].id);
    anchor = index;
  }
  activeRow = index;
  paintSelection();
}

function iconFor(item, icon) {
  if (folder(item) || item.kind === 'text' || item.kind === 'link') return;
  if (!icons.has(item.id)) {
    icons.set(item.id, (async () => {
      if (item.kind === 'media' && host.preview) {
        const preview = await host.preview(item.id).catch(() => null);
        if (preview) return preview;
      }
      return (await host.action('icon', { id: item.id }))?.url;
    })().catch(() => null));
  }
  icons.get(item.id).then(url => {
    if (!url || !icon.isConnected) return;
    const img = node('img');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    img.addEventListener('load', () => {
      icon.replaceChildren(img);
      icon.classList.add('has-image');
    }, { once: true });
  });
}

function renderFiles({ animate = false, previous } = {}) {
  const query = search.value.trim().replace(/^#/, '').toLocaleLowerCase();
  const focused = visible[activeRow]?.id;
  const scroll = animate ? 0 : files.scrollTop;
  visible = state.items.filter(item => (!item.tabId ? state.tabs[0]?.id === currentTab : item.tabId === currentTab)
    && (kind.value === 'all' || (kind.value === 'file' ? item.kind === 'file' || folder(item) : item.kind === kind.value))
    && (!query || [item.name, item.text, ...(item.tags || [])].some(value => value?.toLocaleLowerCase().includes(query))));
  visible.sort(comparator);
  const ids = new Set(visible.map(item => item.id));
  for (const id of selection) if (!ids.has(id)) selection.delete(id);
  activeRow = visible.findIndex(item => item.id === focused);
  if (anchor >= visible.length) anchor = -1;
  const fragment = document.createDocumentFragment();
  for (const [index, item] of visible.entries()) {
    const tile = node('div', null, 'chip-file');
    tile.role = 'option';
    tile.id = `chip-entry-${index}`;
    tile.dataset.id = item.id;
    tile.draggable = true;
    tile.title = item.name;
    const icon = node('span', folder(item) ? '' : item.kind === 'link' ? 'URL' : extension(item) || 'FILE', 'chip-icon');
    icon.dataset.kind = folder(item) ? 'folder' : item.kind;
    icon.setAttribute('aria-hidden', 'true');
    tile.append(icon, node('strong', item.name, 'chip-name'), node('span', kindLabel(item), 'chip-file-meta'));
    tile.addEventListener('click', event => { files.focus({ preventScroll: true }); choose(index, event); });
    tile.addEventListener('dblclick', () => openItem(item));
    tile.addEventListener('contextmenu', event => {
      event.preventDefault();
      if (!selection.has(item.id)) choose(index);
      showItemMenu(item, event.clientX, event.clientY);
    });
    tile.addEventListener('dragstart', event => beginDrag(event, index));
    if (previous && !previous.has(item.id)) tile.classList.add('is-added');
    fragment.append(tile);
    iconFor(item, icon);
  }
  files.replaceChildren(fragment);
  files.scrollTop = scroll;
  files.classList.remove('is-switching');
  if (animate) requestAnimationFrame(() => files.classList.add('is-switching'));
  byId('empty').hidden = visible.length > 0;
  byId('empty').querySelector('strong').textContent = query ? 'Ничего не найдено' : 'Вкладка пуста';
  byId('empty').querySelector('span').hidden = Boolean(query);
  paintSelection();
}

function paintTabArrows() {
  const overflow = tabs.scrollWidth > tabs.clientWidth + 2;
  byId('tabs-prev').hidden = !overflow;
  byId('tabs-next').hidden = !overflow;
  byId('tabs-prev').disabled = tabs.scrollLeft <= 1;
  byId('tabs-next').disabled = tabs.scrollLeft >= tabs.scrollWidth - tabs.clientWidth - 1;
}

function renderTabs(reveal = false) {
  const scroll = tabs.scrollLeft;
  tabs.replaceChildren(...state.tabs.map(tab => {
    const control = button(tab.name, () => activateTab(tab.id), 'chip-tab');
    control.role = 'tab';
    control.title = tab.name;
    control.dataset.id = tab.id;
    control.setAttribute('aria-selected', String(tab.id === currentTab));
    control.addEventListener('contextmenu', event => {
      event.preventDefault();
      showMenu(event.clientX, event.clientY, [['Переименовать вкладку', () => renameTab(tab)]]);
    });
    bindDrop(control, () => tab.id);
    return control;
  }));
  tabs.scrollLeft = scroll;
  paintTabArrows();
  if (reveal) tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function activateTab(id) {
  if (id === currentTab) return;
  currentTab = id;
  selection.clear();
  activeRow = anchor = -1;
  renderTabs(true);
  renderFiles({ animate: true });
}

async function refresh(preferredTab) {
  const version = ++requestVersion;
  const next = await perform(() => host.state());
  if (!next?.items || version !== requestVersion) return;
  const previous = state.tabs.length ? new Set(state.items.map(item => item.id)) : null;
  const nextIds = new Set(next.items.map(item => item.id));
  if (!reducedMotion.matches) {
    const outgoing = Array.from(files.children).filter(tile => !nextIds.has(tile.dataset.id));
    if (outgoing.length) {
      await Promise.allSettled(outgoing.map(tile => tile.animate(
        [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-4px) scale(.93)' }],
        { duration: 130, easing: 'ease-in', fill: 'forwards' },
      ).finished));
      if (version !== requestVersion) return;
    }
  }
  state = next;
  const valid = state.tabs.some(tab => tab.id === currentTab);
  const nextTab = (state.tabs.find(tab => tab.id === preferredTab) || (valid && state.tabs.find(tab => tab.id === currentTab)) || state.tabs[0])?.id;
  const switched = nextTab !== currentTab;
  if (switched) selection.clear();
  currentTab = nextTab;
  byId('location').textContent = state.root || '';
  byId('location').title = state.root || '';
  for (const id of icons.keys()) if (!nextIds.has(id)) icons.delete(id);
  renderTabs(switched);
  renderFiles({ animate: switched, previous });
}

function openItem(item) {
  // Links open in the browser. Windows shortcuts open through their shell association.
  const open = folder(item) || item.kind === 'link' || ['LNK', 'URL'].includes(extension(item));
  return action(open ? 'open' : 'reveal', { id: item.id });
}

function askName(label, initial = '', allowEmpty = false) {
  byId('name-title').textContent = label;
  nameInput.value = initial;
  nameInput.required = !allowEmpty;
  dialog.returnValue = '';
  dialog.showModal();
  nameInput.select();
  return new Promise(resolve => dialog.addEventListener('close', () => {
    resolve(dialog.returnValue === 'saved' ? nameInput.value.trim() : null);
  }, { once: true }));
}

async function createTab() {
  const name = await askName('Название вкладки');
  if (!name) return;
  const result = await action('createTab', { name });
  if (result) await refresh(result.tab?.id || result.id || result.tabId);
}

async function renameTab(tab) {
  const name = await askName('Переименовать вкладку', tab.name);
  if (name && name !== tab.name && await action('renameTab', { id: tab.id, name })) await refresh();
}

async function renameItem(item) {
  const name = await askName('Переименовать объект', item.name);
  if (name && name !== item.name && await action('rename', { id: item.id, name })) {
    icons.delete(item.id);
    await refresh();
  }
}

async function editTags(item) {
  const tags = await askName('Теги через запятую', (item.tags || []).join(', '), true);
  if (tags !== null && await action('tags', { id: item.id, tags })) await refresh();
}

function hideContext(restore = false) {
  const wasOpen = !context.hidden;
  context.hidden = true;
  if (restore && wasOpen) files.focus({ preventScroll: true });
}

function showMenu(x, y, entries) {
  context.replaceChildren(...entries.map(([label, run, className]) => {
    const control = button(label, event => {
      const copy = event.ctrlKey || event.metaKey;
      hideContext();
      run(copy);
    }, className);
    control.role = 'menuitem';
    return control;
  }));
  context.hidden = false;
  context.style.left = `${Math.max(6, Math.min(x, innerWidth - context.offsetWidth - 6))}px`;
  context.style.top = `${Math.max(6, Math.min(y, innerHeight - context.offsetHeight - 6))}px`;
  context.firstElementChild?.focus();
}

async function moveItems(items, tabId) {
  for (const item of items) {
    if (!await action('moveToTab', { id: item.id, tabId })) break;
  }
  await refresh();
}

async function sendToDesktop(items, copy) {
  for (const item of items) {
    const result = await action('desktop', { id: item.id, copy });
    if (!result || result.cancelled) return;
  }
  await refresh();
  showStatus(copy ? 'Скопировано на рабочий стол' : 'На рабочем столе');
}

const chosen = () => visible.filter(item => selection.has(item.id));

function copyItems(items) {
  if (items.length) return action('copy', { id: items[0].id, ids: items.map(item => item.id) }, 'Скопировано');
}

async function trashItems(items) {
  for (const entry of items) if (!await action('delete', { id: entry.id })) break;
  await refresh();
}

function showItemMenu(item, x, y) {
  const items = chosen();
  const entries = [
    ['Открыть', () => action('open', { id: item.id })],
    ['Показать в Проводнике', () => action('reveal', { id: item.id })],
    ['Копировать', () => copyItems(items)],
    ['На рабочий стол', copy => sendToDesktop(items, copy)],
  ];
  if (!folder(item)) entries.push(['Передать в диалог Capri', () => action('take', { id: item.id })]);
  if (items.length === 1) entries.push(['Переименовать', () => renameItem(item)], ['Теги…', () => editTags(item)]);
  const targets = state.tabs.filter(tab => tab.id !== currentTab);
  if (targets.length) entries.push(['Переместить во вкладку ›', () => showMenu(x, y, targets.map(tab => [tab.name, () => moveItems(items, tab.id)]))]);
  entries.push(['В корзину', () => trashItems(items), 'chip-danger']);
  showMenu(x, y, entries);
}

function beginDrag(event, index) {
  if (!selection.has(visible[index].id)) choose(index);
  const ids = chosen().map(item => item.id);
  const copy = event.ctrlKey || event.metaKey;
  for (const tile of files.children) tile.classList.toggle('is-dragging', selection.has(tile.dataset.id));
  dragging = true;
  event.preventDefault();
  try {
    host.drag({ ids, copy });
  } catch (error) {
    clearDrag();
    showStatus(error.message, true);
  }
  if (!host.onDragDone) setTimeout(clearDrag, 400);
}

function clearDrag() {
  dragging = false;
  for (const tile of files.children) tile.classList.remove('is-dragging');
}

function droppedInput(transfer) {
  const paths = Array.from(transfer.files || [], file => host.pathForFile(file)).filter(Boolean);
  return paths.length ? { files: paths } : { text: transfer.getData('text/plain') || transfer.getData('text/uri-list') };
}

async function importItems(input, tabId = currentTab, move = true) {
  if (!input.files?.length && !input.text?.trim()) return;
  const result = await perform(() => host.add({ ...input, tabId, move }));
  if (!result || result.cancelled) return;
  await refresh(tabId);
  showStatus(move ? 'Помещено в рюкзак' : 'Скопировано в рюкзак');
}

function bindDrop(element, tabId) {
  element.addEventListener('dragover', event => {
    if (dragging || !currentTab || !Array.from(event.dataTransfer.types).some(type => ['Files', 'text/plain', 'text/uri-list'].includes(type))) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.ctrlKey || event.metaKey ? 'copy' : 'move';
    element.classList.add('is-drop-target');
  });
  element.addEventListener('dragleave', event => {
    if (!element.contains(event.relatedTarget)) element.classList.remove('is-drop-target');
  });
  element.addEventListener('drop', event => {
    event.preventDefault();
    element.classList.remove('is-drop-target');
    if (dragging) return;
    const move = !(event.ctrlKey || event.metaKey);
    importItems(droppedInput(event.dataTransfer), tabId(), move);
  });
}

bindDrop(surface, () => currentTab);
search.addEventListener('input', () => renderFiles());
sort.addEventListener('change', () => renderFiles());
kind.addEventListener('change', () => renderFiles());
document.addEventListener('paste', async event => {
  if (event.target.closest('input, textarea, [contenteditable]') || !currentTab) return;
  event.preventDefault();
  const input = droppedInput(event.clipboardData);
  if (input.files?.length || input.text?.trim()) await importItems(input, currentTab, false);
  else if (await action('paste', { tabId: currentTab }, 'Скопировано в рюкзак')) await refresh();
});
document.addEventListener('dragover', event => event.preventDefault());
document.addEventListener('drop', event => event.preventDefault());
if (host.onDragDone) host.onDragDone(clearDrag);
else document.addEventListener('dragend', clearDrag);
document.addEventListener('pointerdown', event => { if (!context.contains(event.target)) hideContext(); });
window.addEventListener('blur', () => hideContext());
window.addEventListener('resize', () => { hideContext(); paintTabArrows(); });
files.addEventListener('click', event => {
  if (event.target === files) { selection.clear(); anchor = activeRow = -1; paintSelection(); }
});
files.addEventListener('keydown', event => {
  const item = visible[activeRow];
  if (event.key === 'Enter' && item) openItem(item);
  else if (event.key === 'F2' && selection.size === 1) renameItem(chosen()[0]);
  else if (event.key === 'Delete' && selection.size) trashItems(chosen());
  else if ((event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') && item) {
    if (!selection.has(item.id)) choose(activeRow);
    const bounds = files.children[activeRow].getBoundingClientRect();
    showItemMenu(item, bounds.left + 5, bounds.bottom);
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    for (const entry of visible) selection.add(entry.id);
    paintSelection();
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
    copyItems(chosen());
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
    const columns = getComputedStyle(files).gridTemplateColumns.split(' ').length;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : Math.max(0, Math.min(visible.length - 1, activeRow < 0 ? 0 : activeRow + offset));
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey) { activeRow = next; paintSelection(); }
    else choose(next, event);
    files.children[next]?.scrollIntoView({ block: 'nearest' });
  } else return;
  event.preventDefault();
});
context.addEventListener('keydown', event => {
  if (event.key === 'Escape') { hideContext(true); return; }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  const controls = Array.from(context.children);
  const step = event.key === 'ArrowDown' ? 1 : -1;
  controls[(controls.indexOf(document.activeElement) + step + controls.length) % controls.length]?.focus();
});
tabs.addEventListener('scroll', paintTabArrows);
byId('tabs-prev').addEventListener('click', () => tabs.scrollBy({ left: -tabs.clientWidth }));
byId('tabs-next').addEventListener('click', () => tabs.scrollBy({ left: tabs.clientWidth }));
byId('new-tab').addEventListener('click', createTab);
byId('cancel-name').addEventListener('click', () => dialog.close());
dialog.querySelector('form').addEventListener('submit', event => {
  event.preventDefault();
  if (!nameInput.required || nameInput.value.trim()) dialog.close('saved');
});
byId('add-files').addEventListener('click', event => {
  const bounds = event.currentTarget.getBoundingClientRect();
  const copyOnOpen = event.ctrlKey || event.metaKey;
  const choosePaths = method => async copy => {
    const paths = await perform(() => host[method]());
    if (paths?.length) importItems({ files: paths }, currentTab, !(copy || copyOnOpen));
  };
  showMenu(bounds.left, bounds.bottom + 5, [['Добавить файлы…', choosePaths('pickFiles')], ['Добавить папку…', choosePaths('pickFolder')]]);
});
for (const [id, method] of [['new-window', 'newWindow'], ['minimize', 'minimize'], ['maximize', 'maximize'], ['close', 'close']]) {
  byId(id).addEventListener('click', () => host[method]());
}
host.onChanged(() => refresh());
host.onError(message => showStatus(message, true));
refresh();
