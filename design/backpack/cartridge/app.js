/* ==========================================================================
   CAPRI // CARTRIDGE BACKPACK — Папки под степпером, ПКМ-меню, 2-рядная сетка
   ========================================================================== */
(function () {
  'use strict';

  const CB = window.CapriBackpack;
  const store = CB.createCartridgeStore();

  const TYPES = [
    { value: 'all', label: 'Всё' },
    { value: 'media', label: 'Медиа' },
    { value: 'text', label: 'Текст' },
    { value: 'link', label: 'Ссылки' },
    { value: 'file', label: 'Файлы' }
  ];

  const shell = document.getElementById('ct-shell');
  const reopenBtn = document.getElementById('ct-reopen');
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
  const sizeReadoutEl = document.getElementById('ct-size-readout');
  const fileInput = document.getElementById('ct-file-input');
  const presetBtns = Array.from(document.querySelectorAll('#ct-size-presets [data-w]'));

  folderPrevBtn.innerHTML = CB.icons.chevLeft();
  folderNextBtn.innerHTML = CB.icons.chevRight();
  addFileBtn.innerHTML = CB.icons.plus();
  captureBtn.innerHTML = CB.icons.clipboard();
  closeBtn.innerHTML = CB.icons.close();
  document.getElementById('ct-search-icon').innerHTML = CB.icons.search();
  scrollLeftBtn.innerHTML = CB.icons.chevLeft();
  scrollRightBtn.innerHTML = CB.icons.chevRight();

  let activeFolderId = store.getFolders()[0].id;
  let activeType = 'all';
  let selectedId = store.filter({ folderId: activeFolderId })[0]?.id || null;
  let readerOpen = false;
  let folderMenuOpen = false;
  let editingFolderId = null;
  let ctxState = null; // { itemId, x, y }
  let ctxFoldersOpen = false;
  let dragId = null;

  // ---------- Размеры: пресеты + живой ресайз за угол ----------
  function applyShellSize(w, h) {
    shell.style.width = `${w}px`;
    shell.style.height = `${h}px`;
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      presetBtns.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      applyShellSize(Number(btn.dataset.w), Number(btn.dataset.h));
      closePopovers();
    });
  });

  resizeHandleEl.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    closePopovers();
    const startX = event.clientX;
    const startY = event.clientY;
    const rect = shell.getBoundingClientRect();
    const startW = rect.width;
    const startH = rect.height;
    const maxW = Math.min(780, window.innerWidth - 24);
    const maxH = Math.min(440, window.innerHeight - 96);

    shell.classList.add('is-resizing');
    presetBtns.forEach((b) => b.classList.remove('is-active'));
    resizeHandleEl.setPointerCapture(event.pointerId);

    const onMove = (moveEvt) => {
      const w = Math.round(Math.max(380, Math.min(maxW, startW + (moveEvt.clientX - startX))));
      const h = Math.round(Math.max(210, Math.min(maxH, startH + (moveEvt.clientY - startY))));
      applyShellSize(w, h);
      sizeReadoutEl.hidden = false;
      sizeReadoutEl.textContent = `${w}×${h}`;
    };

    const onUp = () => {
      shell.classList.remove('is-resizing');
      sizeReadoutEl.hidden = true;
      resizeHandleEl.removeEventListener('pointermove', onMove);
      resizeHandleEl.removeEventListener('pointerup', onUp);
      resizeHandleEl.removeEventListener('pointercancel', onUp);
    };

    resizeHandleEl.addEventListener('pointermove', onMove);
    resizeHandleEl.addEventListener('pointerup', onUp);
    resizeHandleEl.addEventListener('pointercancel', onUp);
  });

  // ---------- Папки: клик по названию открывает меню прямо под ним ----------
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

  function stepFolder(delta) {
    const folders = store.getFolders();
    const idx = folders.findIndex((f) => f.id === activeFolderId);
    const nextIdx = (idx + delta + folders.length) % folders.length;
    selectFolder(folders[nextIdx].id);
  }

  function selectFolder(id) {
    activeFolderId = id;
    readerOpen = false;
    closePopovers();
    folderValBtn.classList.remove('is-step');
    void folderValBtn.offsetWidth;
    folderValBtn.classList.add('is-step');
    render();
  }

  folderPrevBtn.addEventListener('click', () => stepFolder(-1));
  folderNextBtn.addEventListener('click', () => stepFolder(1));
  folderStepperEl.addEventListener('wheel', (event) => {
    event.preventDefault();
    stepFolder(event.deltaY > 0 ? 1 : -1);
  }, { passive: false });

  folderValBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const next = !folderMenuOpen;
    closePopovers();
    folderMenuOpen = next;
    folderStepperEl.classList.toggle('is-open', next);
    folderValBtn.setAttribute('aria-expanded', String(next));
    renderFolderMenu();
  });

  // ---------- Действия шапки, поиск, скролл обоймы, Drop ----------
  addFileBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const added = store.addFiles(fileInput.files, activeFolderId);
    fileInput.value = '';
    if (added.length) {
      selectedId = added[0].id;
      render();
      CB.showToast(shell, `+${added.length}`);
    }
  });

  captureBtn.addEventListener('click', () => {
    const item = store.addMockClipboard(activeFolderId);
    selectedId = item.id;
    render();
    CB.showToast(shell, `+ ${item.name}`);
  });

  closeBtn.addEventListener('click', () => {
    closePopovers();
    shell.classList.add('is-closed');
    reopenBtn.hidden = false;
  });

  reopenBtn.addEventListener('click', () => {
    shell.classList.remove('is-closed');
    reopenBtn.hidden = true;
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

  deckEl.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    deckEl.scrollLeft += event.deltaY;
  }, { passive: false });

  scrollLeftBtn.addEventListener('click', () => { deckEl.scrollLeft -= 240; });
  scrollRightBtn.addEventListener('click', () => { deckEl.scrollLeft += 240; });

  CB.attachDropZone(shell, {
    addFiles: (files) => store.addFiles(files, activeFolderId)
  }, (added) => {
    if (added.length) {
      selectedId = added[0].id;
      render();
      CB.showToast(shell, `+${added.length}`);
    }
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('.ct-popover, .ct-folder-stepper .bp-stepper__val')) return;
    if (folderMenuOpen || ctxState) closePopovers();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (folderMenuOpen || ctxState) {
        closePopovers();
        return;
      }
      if (readerOpen) {
        readerOpen = false;
        render();
        return;
      }
    }
    if (event.target.closest('input, textarea, button')) return;
    if (event.code === 'Space' && selectedId) {
      event.preventDefault();
      readerOpen = !readerOpen;
      render();
    } else if (event.key === 'Enter' && selectedId) {
      const item = store.getById(selectedId);
      if (item) takeItem(item);
    }
  });

  function takeItem(item) {
    const taken = store.take(item.id);
    if (!taken) return;
    closePopovers();
    CB.showToast(shell, `В чат: ${taken.name}`);
  }

  function moveChipTo(chipId, folderId) {
    const target = store.getFolder(folderId);
    if (!target) return;
    store.moveToFolder(chipId, folderId);
    closePopovers();
    readerOpen = false;
    render();
    CB.showToast(shell, `→ ${target.name}`);
  }

  // ---------- Рендер степпера папок и пилюль типов ----------
  function renderFolderStepper() {
    const folders = store.getFolders();
    const current = store.getFolder(activeFolderId) || folders[0];
    activeFolderId = current.id;
    folderValBtn.textContent = current.name;
    folderPipsEl.innerHTML = folders
      .map((f) => `<i class="${f.id === activeFolderId ? 'is-on' : ''}"></i>`)
      .join('');
  }

  function renderTypePills() {
    const counts = store.getFolderCountsByKind(activeFolderId);
    typesEl.replaceChildren();
    TYPES.forEach((t) => {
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

  // ---------- Меню папок: позиционируется прямо под степпером ----------
  function positionFolderMenu() {
    const shellRect = shell.getBoundingClientRect();
    const stepRect = folderStepperEl.getBoundingClientRect();
    const menuW = folderMenuEl.offsetWidth || 228;
    const top = Math.round(Math.max(28, stepRect.bottom - shellRect.top + 5));
    const desiredLeft = stepRect.left - shellRect.left;
    const left = Math.round(Math.max(14, Math.min(shellRect.width - menuW - 14, desiredLeft)));
    const maxH = Math.max(120, Math.round(shellRect.height - top - 14));
    folderMenuEl.style.left = `${left}px`;
    folderMenuEl.style.top = `${top}px`;
    folderMenuEl.style.maxHeight = `${maxH}px`;
  }

  function renderFolderMenu() {
    if (!folderMenuOpen) {
      folderMenuEl.hidden = true;
      folderMenuEl.replaceChildren();
      return;
    }

    const folders = store.getFolders();
    folderMenuEl.hidden = false;
    folderMenuEl.innerHTML = `
      <div class="ct-menu-list" data-fm="list"></div>
      <form class="ct-folder-add" data-fm="add-form">
        <input class="ct-inline-input" type="text" maxlength="24" placeholder="Новая папка..." aria-label="Название новой папки">
        <button type="submit" class="bp-btn">+ Папка</button>
      </form>
    `;

    const list = folderMenuEl.querySelector('[data-fm="list"]');
    folders.forEach((folder) => {
      const row = document.createElement('div');
      row.className = `ct-folder-row${folder.id === activeFolderId ? ' is-active' : ''}`;

      if (editingFolderId === folder.id) {
        row.innerHTML = `
          <div class="ct-folder-edit">
            <input class="ct-inline-input" type="text" maxlength="24" value="${CB.escapeHtml(folder.name)}" aria-label="Новое имя папки">
            <button type="button" class="ct-folder-row__act" data-ed="save" title="Сохранить">${CB.icons.check()}</button>
            <button type="button" class="ct-folder-row__act is-del" data-ed="cancel" title="Отмена">${CB.icons.close()}</button>
          </div>
        `;
        const inp = row.querySelector('input');
        const save = () => {
          if (store.renameFolder(folder.id, inp.value)) {
            editingFolderId = null;
            render();
            renderFolderMenu();
          }
        };
        row.querySelector('[data-ed="save"]').addEventListener('click', save);
        row.querySelector('[data-ed="cancel"]').addEventListener('click', () => {
          editingFolderId = null;
          renderFolderMenu();
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); save(); }
          if (e.key === 'Escape') { e.preventDefault(); editingFolderId = null; renderFolderMenu(); }
        });
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
      } else {
        const count = store.getFolderCount(folder.id);
        row.innerHTML = `
          <button type="button" class="ct-folder-row__pick">
            <span>${CB.escapeHtml(folder.name)}</span>
            <small>${count}</small>
          </button>
          <button type="button" class="ct-folder-row__act" data-act="rename" title="Переименовать">${CB.icons.edit()}</button>
          <button type="button" class="ct-folder-row__act is-del" data-act="del" title="Удалить папку" ${folders.length <= 1 ? 'disabled' : ''}>${CB.icons.close()}</button>
        `;
        row.querySelector('.ct-folder-row__pick').addEventListener('click', () => selectFolder(folder.id));
        row.querySelector('[data-act="rename"]').addEventListener('click', (e) => {
          e.stopPropagation();
          editingFolderId = folder.id;
          renderFolderMenu();
        });
        row.querySelector('[data-act="del"]').addEventListener('click', (e) => {
          e.stopPropagation();
          const hadItems = store.getFolderCount(folder.id) > 0;
          const res = store.deleteFolder(folder.id);
          if (!res.ok) return;
          if (activeFolderId === folder.id) activeFolderId = res.fallbackFolderId;
          render();
          renderFolderMenu();
          CB.showToast(shell, hadItems ? 'Папка удалена, чипы перенесены' : 'Папка удалена');
        });
      }
      list.appendChild(row);
    });

    const addForm = folderMenuEl.querySelector('[data-fm="add-form"]');
    const addInput = addForm.querySelector('input');
    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const created = store.createFolder(addInput.value);
      if (!created) return;
      activeFolderId = created.id;
      closePopovers();
      render();
      CB.showToast(shell, `Папка «${created.name}»`);
    });

    positionFolderMenu();
  }

  // ---------- Контекстное меню ПКМ (чистый спокойный список) ----------
  function positionContextMenu() {
    if (!ctxState) return;
    const shellRect = shell.getBoundingClientRect();
    const menuW = ctxMenuEl.offsetWidth || 194;
    const menuH = ctxMenuEl.offsetHeight || 226;
    const left = Math.max(14, Math.min(shellRect.width - menuW - 14, ctxState.x - shellRect.left));
    const top = Math.max(28, Math.min(shellRect.height - menuH - 14, ctxState.y - shellRect.top));
    ctxMenuEl.style.left = `${Math.round(left)}px`;
    ctxMenuEl.style.top = `${Math.round(top)}px`;
  }

  function renderContextMenu() {
    if (!ctxState) {
      ctxMenuEl.hidden = true;
      ctxMenuEl.replaceChildren();
      return;
    }
    const item = store.getById(ctxState.itemId);
    if (!item) {
      ctxState = null;
      ctxMenuEl.hidden = true;
      return;
    }

    const folders = store.getFolders();
    ctxMenuEl.hidden = false;
    ctxMenuEl.innerHTML = `
      <button type="button" class="ct-ctx-item is-primary" data-ctx="take">${CB.icons.send()} В чат</button>
      <button type="button" class="ct-ctx-item" data-ctx="peek">${CB.icons.eye()} Просмотр</button>
      <button type="button" class="ct-ctx-item" data-ctx="copy">${CB.icons.copy()} Копировать</button>
      <button type="button" class="ct-ctx-item" data-ctx="open">${CB.icons.link()} Открыть</button>
      <button type="button" class="ct-ctx-item" data-ctx="pin">${CB.icons.pin()} ${item.pinned ? 'Открепить' : 'Закрепить'}</button>
      <div class="ct-ctx-sep" role="separator"></div>
      <button type="button" class="ct-ctx-item has-sub" data-ctx="toggle-folders" aria-expanded="${ctxFoldersOpen}">
        ${CB.icons.folderMove()}
        <span>В папку</span>
        <span class="ct-ctx-chev">${ctxFoldersOpen ? '▾' : '▸'}</span>
      </button>
      <div class="ct-ctx-sublist" data-ctx="folders" ${ctxFoldersOpen ? '' : 'hidden'}></div>
      <div class="ct-ctx-sep" role="separator"></div>
      <button type="button" class="ct-ctx-item is-danger" data-ctx="del">${CB.icons.trash()} Удалить</button>
    `;

    const folderBar = ctxMenuEl.querySelector('[data-ctx="folders"]');
    folders.forEach((f) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ct-ctx-folder-btn${f.id === item.folderId ? ' is-current' : ''}`;
      btn.textContent = f.name;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (f.id === item.folderId) { closePopovers(); return; }
        moveChipTo(item.id, f.id);
      });
      folderBar.appendChild(btn);
    });

    ctxMenuEl.querySelector('[data-ctx="toggle-folders"]').addEventListener('click', (e) => {
      e.stopPropagation();
      ctxFoldersOpen = !ctxFoldersOpen;
      renderContextMenu();
    });

    ctxMenuEl.querySelector('[data-ctx="take"]').addEventListener('click', () => takeItem(item));
    ctxMenuEl.querySelector('[data-ctx="peek"]').addEventListener('click', () => {
      selectedId = item.id;
      readerOpen = true;
      closePopovers();
      render();
    });
    ctxMenuEl.querySelector('[data-ctx="copy"]').addEventListener('click', () => {
      CB.copyChipText(item);
      closePopovers();
      CB.showToast(shell, 'Скопировано');
    });
    ctxMenuEl.querySelector('[data-ctx="open"]').addEventListener('click', () => {
      closePopovers();
      CB.showToast(shell, `Открыто: ${item.name}`);
    });
    ctxMenuEl.querySelector('[data-ctx="pin"]').addEventListener('click', () => {
      store.togglePin(item.id);
      closePopovers();
      render();
    });
    ctxMenuEl.querySelector('[data-ctx="del"]').addEventListener('click', () => {
      store.remove(item.id);
      closePopovers();
      render();
    });

    positionContextMenu();
  }

  // ---------- Встроенный просмотрщик ----------
  function renderReader(item) {
    if (!readerOpen || !item) {
      readerEl.hidden = true;
      readerEl.replaceChildren();
      return;
    }

    readerEl.hidden = false;
    let bodyHtml = `<pre class="ct-reader__text">${CB.escapeHtml(item.name)} (${CB.formatBytes(item.bytes)})</pre>`;
    if (item.kind === 'text') {
      bodyHtml = `<pre class="ct-reader__text">${CB.escapeHtml(item.text)}</pre>`;
    } else if (item.kind === 'link') {
      bodyHtml = `<span class="ct-reader__url">${CB.escapeHtml(item.text)}</span>`;
    } else if (item.kind === 'media' && item.preview) {
      bodyHtml = `<img class="ct-reader__img" src="${CB.escapeHtml(item.preview)}" alt="${CB.escapeHtml(item.name)}">`;
    }

    readerEl.innerHTML = `
      <div class="ct-reader__head">
        <div class="ct-reader__meta">
          <span class="bp-kind-badge">${CB.badgeText(item)}</span>
          <strong>${CB.escapeHtml(item.name)}</strong>
          <span>${CB.formatBytes(item.bytes)} · ${CB.formatDate(item.created)}</span>
        </div>
        <div class="ct-reader__acts">
          <button type="button" class="bp-btn is-green" data-reader="take">В чат →</button>
          <button type="button" class="bp-btn" data-reader="copy" title="Скопировать">${CB.icons.copy()}</button>
          <button type="button" class="bp-icon-btn is-close" style="width:24px;height:22px" data-reader="close" title="Скрыть" aria-label="Скрыть">${CB.icons.close()}</button>
        </div>
      </div>
      <div class="ct-reader__scroll">${bodyHtml}</div>
    `;

    readerEl.querySelector('[data-reader="take"]').addEventListener('click', () => takeItem(item));
    readerEl.querySelector('[data-reader="copy"]').addEventListener('click', () => {
      CB.copyChipText(item);
      CB.showToast(shell, 'Скопировано');
    });
    readerEl.querySelector('[data-reader="close"]').addEventListener('click', () => {
      readerOpen = false;
      render();
    });
  }

  // ---------- Основной рендер ----------
  function render() {
    renderFolderStepper();
    renderTypePills();

    const folderCount = store.getFolderCount(activeFolderId);
    countEl.textContent = `${folderCount} ЧИП.`;

    const visible = store.filter({
      folderId: activeFolderId,
      kind: activeType,
      query: searchEl.value
    });

    if (!visible.some((entry) => entry.id === selectedId)) {
      selectedId = visible[0]?.id || null;
      readerOpen = false;
    }

    deckEl.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'ct-empty';
      if (folderCount && (activeType !== 'all' || searchEl.value.trim())) {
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
      renderReader(null);
      return;
    }

    visible.forEach((item) => {
      const card = document.createElement('article');
      card.className = `ct-card${item.id === selectedId ? ' is-active' : ''}`;
      card.dataset.kind = item.kind;
      card.draggable = true;
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', String(item.id === selectedId));

      let bodyHtml = `<span class="ct-card__icon">${CB.kindIcon(item.kind)}</span>`;
      if (item.kind === 'media' && item.preview) {
        bodyHtml = `<img src="${CB.escapeHtml(item.preview)}" alt="${CB.escapeHtml(item.name)}">`;
      } else if (item.kind === 'text' || item.kind === 'link') {
        bodyHtml = `<p class="ct-card__snippet">${CB.escapeHtml(item.text)}</p>`;
      }

      const label = item.kind === 'text' ? item.text.split(/\r?\n/)[0] || item.name : item.name;
      card.innerHTML = `
        <div class="ct-card__head">
          <span class="bp-kind-badge">${CB.badgeText(item)}</span>
          ${item.pinned ? `<span class="ct-card__pin" title="Закреплён">${CB.icons.pin()}</span>` : ''}
        </div>
        <div class="ct-card__body">${bodyHtml}</div>
        <div class="ct-card__name" title="${CB.escapeHtml(label)}">${CB.escapeHtml(label)}</div>
      `;

      card.addEventListener('click', () => {
        selectedId = item.id;
        render();
      });
      card.addEventListener('dblclick', () => {
        selectedId = item.id;
        readerOpen = true;
        render();
      });
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        selectedId = item.id;
        closePopovers();
        ctxState = { itemId: item.id, x: event.clientX, y: event.clientY };
        render();
        renderContextMenu();
      });

      card.addEventListener('dragstart', (event) => {
        dragId = item.id;
        card.classList.add('is-dragging');
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('text/plain', item.text || item.name);
      });
      card.addEventListener('dragend', () => {
        dragId = null;
        card.classList.remove('is-dragging');
      });
      card.addEventListener('dragover', (event) => {
        if (!dragId || dragId === item.id) return;
        event.preventDefault();
      });
      card.addEventListener('drop', (event) => {
        if (!dragId || dragId === item.id) return;
        event.preventDefault();
        store.reorder(dragId, item.id);
        dragId = null;
        render();
      });

      deckEl.appendChild(card);
    });

    const current = visible.find((entry) => entry.id === selectedId) || visible[0];
    renderReader(current);
    if (folderMenuOpen) renderFolderMenu();
  }

  render();
})();
