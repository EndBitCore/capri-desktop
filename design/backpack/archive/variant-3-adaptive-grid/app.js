/* ==========================================================================
   ВАРИАНТ 3: «Адаптивный инвентарь + выезжающий инспектор»
   ========================================================================== */
(function () {
  'use strict';

  const CB = window.CapriBackpack;
  const store = CB.createStore();
  const shell = document.getElementById('bp-shell');

  const stage = CB.initStage({
    activeId: 'v3',
    store,
    caption: '<strong>Вариант 3 · Сетка + шторка</strong> <span>524×352 px · Чистая сетка без ломки, детали выезжают снизу по ⋯ / ПКМ</span>',
    onClipboard: (item) => {
      render();
      CB.showToast(shell, `Буфер: + ${item.name}`);
    }
  });

  const viewToggleBtn = document.getElementById('v3-view-toggle');
  viewToggleBtn.innerHTML = CB.icons.list();
  document.getElementById('v3-add-file').innerHTML = CB.icons.plus();
  document.getElementById('v3-capture').innerHTML = CB.icons.clipboard();
  document.getElementById('v3-close').innerHTML = CB.icons.close();
  document.getElementById('v3-search-icon').innerHTML = CB.icons.search();
  document.querySelector('#v3-filter-stepper [data-step="prev"]').innerHTML = CB.icons.chevLeft();
  document.querySelector('#v3-filter-stepper [data-step="next"]').innerHTML = CB.icons.chevRight();

  const countEl = document.getElementById('v3-count');
  const searchEl = document.getElementById('v3-search');
  const searchClearEl = document.getElementById('v3-search-clear');
  const matchesEl = document.getElementById('v3-matches');
  const itemsEl = document.getElementById('v3-items');
  const sheetEl = document.getElementById('v3-sheet');
  const fileInput = document.getElementById('v3-file-input');

  let activeFilter = 'all';
  let listMode = false;
  let inspectedId = null;
  let dragId = null;

  CB.bindStepper(
    document.getElementById('v3-filter-stepper'),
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

  viewToggleBtn.addEventListener('click', () => {
    listMode = !listMode;
    itemsEl.classList.toggle('is-list', listMode);
    viewToggleBtn.innerHTML = listMode ? CB.icons.grid() : CB.icons.list();
    CB.showToast(shell, listMode ? 'Вид: Список' : 'Вид: Сетка');
  });

  document.getElementById('v3-add-file').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const added = store.addFiles(fileInput.files);
    fileInput.value = '';
    if (added.length) {
      render();
      CB.showToast(shell, `Добавлено файлов: ${added.length}`);
    }
  });

  document.getElementById('v3-capture').addEventListener('click', () => {
    const item = store.addMockClipboard();
    render();
    CB.showToast(shell, `Снято из буфера: ${item.name}`);
  });

  document.getElementById('v3-close').addEventListener('click', () => stage.closeShell());

  searchEl.addEventListener('input', () => {
    searchClearEl.hidden = !searchEl.value;
    render();
  });
  searchClearEl.addEventListener('click', () => {
    searchEl.value = '';
    searchClearEl.hidden = true;
    render();
  });

  CB.attachDropZone(shell, store, (added) => {
    if (added.length) {
      render();
      CB.showToast(shell, `Закинуто в чип: ${added.length}`);
    }
  });

  function takeItem(item) {
    const taken = store.take(item.id);
    if (!taken) return;
    if (inspectedId === item.id) inspectedId = null;
    stage.sendToChat(taken);
    render();
    CB.showToast(shell, `В чат: ${taken.name}`);
  }

  function openSheet(id) {
    inspectedId = inspectedId === id ? null : id;
    render();
  }

  function renderSheet() {
    const item = inspectedId ? store.getById(inspectedId) : null;
    if (!item) {
      sheetEl.hidden = true;
      sheetEl.replaceChildren();
      return;
    }

    sheetEl.hidden = false;
    const thumbHtml = item.kind === 'media' && item.preview
      ? `<img src="${CB.escapeHtml(item.preview)}" alt="${CB.escapeHtml(item.name)}">`
      : CB.kindIcon(item.kind);

    sheetEl.innerHTML = `
      <div class="v3-sheet__top">
        <div class="v3-sheet__thumb">${thumbHtml}</div>
        <div class="v3-sheet__info">
          <strong title="${CB.escapeHtml(item.name)}">${CB.escapeHtml(item.name)}</strong>
          <small>${CB.kindLabel(item.kind)} · ${CB.formatBytes(item.bytes)} · ${CB.formatDate(item.created)}</small>
          ${item.text ? `<p class="v3-sheet__snippet">${CB.escapeHtml(item.text)}</p>` : ''}
        </div>
        <button type="button" class="bp-icon-btn is-close" data-sheet="close" aria-label="Свернуть">${CB.icons.close()}</button>
      </div>
      <div class="v3-sheet__tags">
        <span class="bp-kind-badge">#ТЕГИ</span>
        <input type="text" data-sheet="tags" value="${CB.escapeHtml((item.tags || []).join(', '))}" placeholder="добавь #теги через запятую">
      </div>
      <div class="v3-sheet__actions">
        <button type="button" class="bp-btn is-green is-primary" data-sheet="take">В чат →</button>
        <button type="button" class="bp-btn" data-sheet="copy">${CB.icons.copy()} Копия</button>
        <button type="button" class="bp-btn is-pin${item.pinned ? ' is-active' : ''}" data-sheet="pin">${CB.icons.pin()}</button>
        <button type="button" class="bp-btn is-danger" data-sheet="del">${CB.icons.trash()}</button>
      </div>
    `;

    sheetEl.querySelector('[data-sheet="close"]').addEventListener('click', () => {
      inspectedId = null;
      render();
    });
    sheetEl.querySelector('[data-sheet="tags"]').addEventListener('change', (event) => {
      store.updateTags(item.id, event.target.value);
      render();
    });
    sheetEl.querySelector('[data-sheet="take"]').addEventListener('click', () => takeItem(item));
    sheetEl.querySelector('[data-sheet="copy"]').addEventListener('click', () => {
      CB.copyChipText(item);
      CB.showToast(shell, 'Скопировано');
    });
    sheetEl.querySelector('[data-sheet="pin"]').addEventListener('click', () => {
      store.togglePin(item.id);
      render();
    });
    sheetEl.querySelector('[data-sheet="del"]').addEventListener('click', () => {
      store.remove(item.id);
      inspectedId = null;
      render();
    });
  }

  function render() {
    const all = store.getItems();
    const visible = store.filter({ kind: activeFilter, query: searchEl.value });
    countEl.textContent = `${all.length} ЧИП.`;
    matchesEl.textContent = `${visible.length} / ${all.length}`;

    itemsEl.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'v3-empty';
      empty.textContent = all.length ? 'Ничего не найдено по запросу' : 'Кинь файлы прямо в это окно или скопируй текст';
      itemsEl.appendChild(empty);
      renderSheet();
      return;
    }

    visible.forEach((item) => {
      const card = document.createElement('article');
      card.className = `v3-card${item.id === inspectedId ? ' is-inspected' : ''}`;
      card.dataset.kind = item.kind;
      card.draggable = true;

      let previewHtml = CB.kindIcon(item.kind);
      if (item.kind === 'media' && item.preview) {
        previewHtml = `<img src="${CB.escapeHtml(item.preview)}" alt="${CB.escapeHtml(item.name)}">`;
      } else if (item.kind === 'text' || item.kind === 'link') {
        previewHtml = `<p class="v3-card__text">${CB.escapeHtml(item.text)}</p>`;
      }

      const titleText = item.kind === 'text' ? item.text.split(/\r?\n/)[0] || item.name : item.name;
      card.innerHTML = `
        <div class="v3-card__head">
          <span class="bp-kind-badge">${CB.badgeText(item)}</span>
          <span class="v3-card__meta-right">
            ${item.pinned ? `<span class="v3-card__pin" title="Закреплён">${CB.icons.pin()}</span>` : ''}
            <span>${CB.formatBytes(item.bytes)}</span>
          </span>
        </div>
        <div class="v3-card__preview">${previewHtml}</div>
        <div class="v3-card__title" title="${CB.escapeHtml(labelOrName(titleText, item.name))}">${CB.escapeHtml(titleText)}</div>
        <div class="v3-card__hover">
          <button type="button" class="v3-hover-take">В чат</button>
          <button type="button" class="v3-hover-more" title="Инспектор">⋯</button>
        </div>
      `;

      card.querySelector('.v3-hover-take').addEventListener('click', (event) => {
        event.stopPropagation();
        takeItem(item);
      });
      card.querySelector('.v3-hover-more').addEventListener('click', (event) => {
        event.stopPropagation();
        openSheet(item.id);
      });
      card.addEventListener('click', () => openSheet(item.id));
      card.addEventListener('dblclick', () => takeItem(item));
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        openSheet(item.id);
      });

      card.addEventListener('dragstart', (event) => {
        dragId = item.id;
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('text/plain', item.text || item.name);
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

      itemsEl.appendChild(card);
    });

    renderSheet();
  }

  function labelOrName(title, fallback) {
    return title || fallback;
  }

  render();
})();
