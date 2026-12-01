import { icons, escapeHtml } from './backpack-ui.js';

const PAD_X = 22;
const PAD_TOP = 30;
const PAD_BOTTOM = 20;

function positionFolderMenu(shell, folderStepperEl, folderMenuEl) {
  const shellRect = shell.getBoundingClientRect();
  const stepRect = folderStepperEl.getBoundingClientRect();
  const menuW = Math.min(228, Math.max(160, Math.round(shellRect.width - PAD_X * 2)));
  folderMenuEl.style.width = `${menuW}px`;
  const top = Math.round(Math.max(PAD_TOP, stepRect.bottom - shellRect.top + 5));
  const desiredLeft = stepRect.left - shellRect.left;
  const left = Math.round(Math.max(PAD_X, Math.min(shellRect.width - menuW - PAD_X, desiredLeft)));
  const maxH = Math.max(88, Math.round(shellRect.height - top - PAD_BOTTOM));
  folderMenuEl.style.left = `${left}px`;
  folderMenuEl.style.top = `${top}px`;
  folderMenuEl.style.maxHeight = `${maxH}px`;
}

export function renderFolderMenu({
  shell, folderStepperEl, folderMenuEl, tabs, items, activeFolderId,
  editingFolderId, open, onSelectFolder, onStartEdit, onCancelEdit,
  onRenameFolder, onDeleteFolder, onCreateFolder,
}) {
  if (!open) {
    folderMenuEl.hidden = true;
    folderMenuEl.replaceChildren();
    return;
  }

  const defaultTabId = tabs[0]?.id;
  folderMenuEl.hidden = false;
  folderMenuEl.innerHTML = `
    <div class="ct-menu-list" data-fm="list"></div>
    <form class="ct-folder-add" data-fm="add-form">
      <input class="ct-inline-input" type="text" maxlength="24" placeholder="Новая папка..." aria-label="Название новой папки">
      <button type="submit" class="bp-btn">+ Папка</button>
    </form>
  `;

  const list = folderMenuEl.querySelector('[data-fm="list"]');
  tabs.forEach(folder => {
    const row = document.createElement('div');
    row.className = `ct-folder-row${folder.id === activeFolderId ? ' is-active' : ''}`;

    if (editingFolderId === folder.id) {
      row.innerHTML = `
        <div class="ct-folder-edit">
          <input class="ct-inline-input" type="text" maxlength="24" value="${escapeHtml(folder.name)}" aria-label="Новое имя папки">
          <button type="button" class="ct-folder-row__act" data-ed="save" title="Сохранить">${icons.check()}</button>
          <button type="button" class="ct-folder-row__act is-del" data-ed="cancel" title="Отмена">${icons.close()}</button>
        </div>
      `;
      const inp = row.querySelector('input');
      const save = () => onRenameFolder(folder.id, inp.value);
      row.querySelector('[data-ed="save"]').addEventListener('click', save);
      row.querySelector('[data-ed="cancel"]').addEventListener('click', onCancelEdit);
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); save(); }
        if (e.key === 'Escape') { e.preventDefault(); onCancelEdit(); }
      });
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    } else {
      const count = items.filter(item => (item.tabId || defaultTabId) === folder.id).length;
      row.innerHTML = `
        <button type="button" class="ct-folder-row__pick">
          <span>${escapeHtml(folder.name)}</span>
          <small>${count}</small>
        </button>
        <button type="button" class="ct-folder-row__act" data-act="rename" title="Переименовать">${icons.edit()}</button>
        <button type="button" class="ct-folder-row__act is-del" data-act="del" title="Удалить папку" ${tabs.length <= 1 ? 'disabled' : ''}>${icons.close()}</button>
      `;
      row.querySelector('.ct-folder-row__pick').addEventListener('click', () => onSelectFolder(folder.id));
      row.querySelector('[data-act="rename"]').addEventListener('click', e => {
        e.stopPropagation();
        onStartEdit(folder.id);
      });
      row.querySelector('[data-act="del"]').addEventListener('click', e => {
        e.stopPropagation();
        onDeleteFolder(folder.id, count > 0);
      });
    }
    list.appendChild(row);
  });

  const addForm = folderMenuEl.querySelector('[data-fm="add-form"]');
  const addInput = addForm.querySelector('input');
  addForm.addEventListener('submit', e => {
    e.preventDefault();
    onCreateFolder(addInput.value);
  });

  positionFolderMenu(shell, folderStepperEl, folderMenuEl);
}

function positionContextMenu(shell, ctxMenuEl, ctxState) {
  if (!ctxState) return;
  const shellRect = shell.getBoundingClientRect();
  const maxH = Math.max(96, Math.round(shellRect.height - PAD_TOP - PAD_BOTTOM));
  ctxMenuEl.style.maxHeight = `${maxH}px`;
  const menuW = ctxMenuEl.offsetWidth || 194;
  const menuH = Math.min(ctxMenuEl.offsetHeight || 226, maxH);
  const left = Math.max(PAD_X, Math.min(shellRect.width - menuW - PAD_X, ctxState.x - shellRect.left));
  const top = Math.max(PAD_TOP, Math.min(shellRect.height - menuH - PAD_BOTTOM, ctxState.y - shellRect.top));
  ctxMenuEl.style.left = `${Math.round(left)}px`;
  ctxMenuEl.style.top = `${Math.round(top)}px`;
}

export function renderContextMenu({
  shell, ctxMenuEl, item, tabs, ctxState, ctxFoldersOpen,
  onToggleFolders, onMoveToFolder, onAction,
}) {
  if (!ctxState || !item) {
    ctxMenuEl.hidden = true;
    ctxMenuEl.replaceChildren();
    return;
  }

  const itemTabId = item.tabId || tabs[0]?.id;
  ctxMenuEl.hidden = false;
  ctxMenuEl.innerHTML = `
    ${item.directory ? '' : `<button type="button" class="ct-ctx-item is-primary" data-ctx="take">${icons.send()} В чат</button>`}
    <button type="button" class="ct-ctx-item" data-ctx="peek">${icons.eye()} Просмотр</button>
    <button type="button" class="ct-ctx-item" data-ctx="copy">${icons.copy()} Копировать</button>
    <button type="button" class="ct-ctx-item" data-ctx="open">${icons.link()} Открыть</button>
    <button type="button" class="ct-ctx-item" data-ctx="reveal">${icons.folder()} Показать в Проводнике</button>
    <button type="button" class="ct-ctx-item" data-ctx="desktop">${icons.send()} На рабочий стол</button>
    <button type="button" class="ct-ctx-item" data-ctx="moveToDirectory">${icons.folderMove()} Переместить в папку…</button>
    <button type="button" class="ct-ctx-item" data-ctx="pin">${icons.pin()} ${item.pinned ? 'Открепить' : 'Закрепить'}</button>
    <div class="ct-ctx-sep" role="separator"></div>
    <button type="button" class="ct-ctx-item has-sub" data-ctx="toggle-folders" aria-expanded="${ctxFoldersOpen}">
      ${icons.folderMove()}
      <span>В папку</span>
      <span class="ct-ctx-chev">${ctxFoldersOpen ? '▾' : '▸'}</span>
    </button>
    <div class="ct-ctx-sublist" data-ctx="folders" ${ctxFoldersOpen ? '' : 'hidden'}></div>
    <div class="ct-ctx-sep" role="separator"></div>
    <button type="button" class="ct-ctx-item is-danger" data-ctx="del">${icons.trash()} Удалить</button>
  `;

  const folderBar = ctxMenuEl.querySelector('[data-ctx="folders"]');
  tabs.forEach(f => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ct-ctx-folder-btn${f.id === itemTabId ? ' is-current' : ''}`;
    btn.textContent = f.name;
    btn.addEventListener('click', e => {
      e.stopPropagation();
      onMoveToFolder(item.id, f.id, f.id === itemTabId);
    });
    folderBar.appendChild(btn);
  });

  ctxMenuEl.querySelector('[data-ctx="toggle-folders"]').addEventListener('click', e => {
    e.stopPropagation();
    onToggleFolders();
  });

  for (const name of ['take', 'peek', 'copy', 'open', 'reveal', 'desktop', 'moveToDirectory', 'pin', 'del']) {
    const btn = ctxMenuEl.querySelector(`[data-ctx="${name}"]`);
    if (btn) btn.addEventListener('click', () => onAction(name, item));
  }

  positionContextMenu(shell, ctxMenuEl, ctxState);
}
