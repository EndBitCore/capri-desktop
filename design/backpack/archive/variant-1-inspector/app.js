/* ==========================================================================
   ВАРИАНТ 1: «Кибер-кассета / Сплит с инспектором»
   ========================================================================== */
(function () {
  'use strict';

  const CB = window.CapriBackpack;
  const store = CB.createStore();
  const shell = document.getElementById('bp-shell');

  const stage = CB.initStage({
    activeId: 'v1',
    store,
    caption: '<strong>Вариант 1 · Сплит-инспектор</strong> <span>536×334 px</span>',
    onClipboard: (item) => {
      selectedId = item.id;
      render();
      CB.showToast(shell, `+ ${item.name}`);
    }
  });

  document.getElementById('v1-add-file').innerHTML = CB.icons.plus();
  document.getElementById('v1-capture').innerHTML = CB.icons.clipboard();
  document.getElementById('v1-close').innerHTML = CB.icons.close();
  document.getElementById('v1-search-icon').innerHTML = CB.icons.search();
  document.querySelector('#v1-filter-stepper [data-step="prev"]').innerHTML = CB.icons.chevLeft();
  document.querySelector('#v1-filter-stepper [data-step="next"]').innerHTML = CB.icons.chevRight();

  const countEl = document.getElementById('v1-count');
  const searchEl = document.getElementById('v1-search');
  const searchClearEl = document.getElementById('v1-search-clear');
  const listEl = document.getElementById('v1-list');
  const previewEl = document.getElementById('v1-preview');
  const metaEl = document.getElementById('v1-meta');
  const tagsEl = document.getElementById('v1-tags');
  const actionsEl = document.getElementById('v1-actions');
  const fileInput = document.getElementById('v1-file-input');

  let activeFilter = 'all';
  let selectedId = store.getItems()[0]?.id || null;
  let dragId = null;

  CB.bindStepper(
    document.getElementById('v1-filter-stepper'),
    [
      { value: 'all', label: 'Всё' },
      { value: 'media', label: 'Медиа' },
      { value: 'text', label: 'Текст' },
      { value: 'link', label: 'Ссылки' },
      { value: 'file', label: 'Файлы' }
    ],
    (opt) => {
      activeFilter = opt.value;
      render();
    }
  );

  document.getElementById('v1-add-file').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const added = store.addFiles(fileInput.files);
    fileInput.value = '';
    if (added.length) {
      selectedId = added[0].id;
      render();
      CB.showToast(shell, `+${added.length}`);
    }
  });

  document.getElementById('v1-capture').addEventListener('click', () => {
    const item = store.addMockClipboard();
    selectedId = item.id;
    render();
    CB.showToast(shell, `+ ${item.name}`);
  });

  document.getElementById('v1-close').addEventListener('click', () => stage.closeShell());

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

  CB.attachDropZone(shell, store, (added) => {
    if (added.length) {
      selectedId = added[0].id;
      render();
      CB.showToast(shell, `+${added.length}`);
    }
  });

  function takeItem(item) {
    const taken = store.take(item.id);
    if (!taken) return;
    stage.sendToChat(taken);
    render();
    CB.showToast(shell, `В чат: ${taken.name}`);
  }

  function renderInspector(item) {
    if (!item) {
      previewEl.innerHTML = '<div class="v1-preview-link"><span>Пусто</span></div>';
      metaEl.innerHTML = '<span>—</span>';
      tagsEl.replaceChildren();
      actionsEl.replaceChildren();
      return;
    }

    if (item.kind === 'media' && item.preview) {
      previewEl.innerHTML = `<div class="v1-preview-media"><img src="${CB.escapeHtml(item.preview)}" alt="${CB.escapeHtml(item.name)}"></div>`;
    } else if (item.kind === 'link') {
      previewEl.innerHTML = `<div class="v1-preview-link"><span>${CB.escapeHtml(item.text)}</span></div>`;
    } else if (item.kind === 'text') {
      previewEl.innerHTML = `<pre class="v1-preview-text">${CB.escapeHtml(item.text)}</pre>`;
    } else {
      previewEl.innerHTML = `
        <div class="v1-preview-file">
          <div class="v1-preview-file__icon">${CB.kindIcon(item.kind)}</div>
          <div class="v1-preview-file__name">${CB.escapeHtml(item.name)}</div>
        </div>
      `;
    }

    metaEl.innerHTML = `
      <strong title="${CB.escapeHtml(item.name)}">${CB.escapeHtml(item.name)}</strong>
      <span>${CB.badgeText(item)} · ${CB.formatBytes(item.bytes)} · ${CB.formatDate(item.created)}</span>
    `;

    tagsEl.replaceChildren();
    (item.tags || []).forEach((tag) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bp-tag-pill';
      btn.textContent = `#${tag}`;
      btn.addEventListener('click', () => {
        searchEl.value = `#${tag}`;
        searchClearEl.hidden = false;
        render();
      });
      tagsEl.appendChild(btn);
    });

    const tagInput = document.createElement('input');
    tagInput.className = 'v1-tag-input';
    tagInput.placeholder = '+ #тег';
    tagInput.value = (item.tags || []).join(', ');
    tagInput.setAttribute('aria-label', 'Теги');
    tagInput.addEventListener('change', () => {
      store.updateTags(item.id, tagInput.value);
      render();
    });
    tagsEl.appendChild(tagInput);

    actionsEl.replaceChildren();
    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'bp-btn is-green is-primary';
    sendBtn.textContent = 'В чат →';
    sendBtn.addEventListener('click', () => takeItem(item));

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'bp-btn';
    copyBtn.innerHTML = CB.icons.copy();
    copyBtn.title = 'Скопировать';
    copyBtn.addEventListener('click', () => {
      CB.copyChipText(item);
      CB.showToast(shell, 'Скопировано');
    });

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = `bp-btn is-pin${item.pinned ? ' is-active' : ''}`;
    pinBtn.innerHTML = CB.icons.pin();
    pinBtn.title = item.pinned ? 'Открепить' : 'Закрепить';
    pinBtn.addEventListener('click', () => {
      store.togglePin(item.id);
      render();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'bp-btn is-danger';
    delBtn.innerHTML = CB.icons.trash();
    delBtn.title = 'Удалить';
    delBtn.addEventListener('click', () => {
      store.remove(item.id);
      render();
    });

    actionsEl.append(sendBtn, copyBtn, pinBtn, delBtn);
  }

  function render() {
    const all = store.getItems();
    const visible = store.filter({ kind: activeFilter, query: searchEl.value });
    countEl.textContent = `${all.length} ЧИП.`;

    if (!visible.some((entry) => entry.id === selectedId)) {
      selectedId = visible[0]?.id || null;
    }

    listEl.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'v1-empty';
      empty.textContent = all.length ? 'Ничего не найдено' : 'Пусто';
      listEl.appendChild(empty);
      renderInspector(null);
      return;
    }

    visible.forEach((item) => {
      const row = document.createElement('div');
      row.className = `v1-row${item.id === selectedId ? ' is-active' : ''}`;
      row.dataset.kind = item.kind;
      row.draggable = true;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(item.id === selectedId));

      const thumbHtml = item.kind === 'media' && item.preview
        ? `<img src="${CB.escapeHtml(item.preview)}" alt="">`
        : CB.kindIcon(item.kind);

      const titleText = item.kind === 'text' ? item.text.split(/\r?\n/)[0] || item.name : item.name;
      row.innerHTML = `
        <div class="v1-row__thumb">${thumbHtml}</div>
        <div class="v1-row__info">
          <div class="v1-row__name">${CB.escapeHtml(titleText)}</div>
          <div class="v1-row__sub">
            <span class="bp-kind-badge">${CB.badgeText(item)}</span>
            <span>${CB.formatBytes(item.bytes)}</span>
          </div>
        </div>
        ${item.pinned ? `<span class="v1-row__pin" title="Закреплён">${CB.icons.pin()}</span>` : '<span></span>'}
      `;

      row.addEventListener('mouseenter', () => {
        if (selectedId === item.id) return;
        selectedId = item.id;
        listEl.querySelectorAll('.v1-row').forEach((node) => node.classList.remove('is-active'));
        row.classList.add('is-active');
        renderInspector(item);
      });

      row.addEventListener('click', () => {
        selectedId = item.id;
        render();
      });

      row.addEventListener('dblclick', () => takeItem(item));

      row.addEventListener('dragstart', (event) => {
        dragId = item.id;
        row.classList.add('is-dragging');
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('text/plain', item.text || item.name);
      });
      row.addEventListener('dragend', () => {
        dragId = null;
        row.classList.remove('is-dragging');
      });
      row.addEventListener('dragover', (event) => {
        if (!dragId || dragId === item.id) return;
        event.preventDefault();
      });
      row.addEventListener('drop', (event) => {
        if (!dragId || dragId === item.id) return;
        event.preventDefault();
        store.reorder(dragId, item.id);
        dragId = null;
        render();
      });

      listEl.appendChild(row);
    });

    renderInspector(visible.find((entry) => entry.id === selectedId) || visible[0]);
  }

  render();
})();
