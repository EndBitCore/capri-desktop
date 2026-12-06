/* ==========================================================================
   ВАРИАНТ 4: «Структурком — Структурный стек + каналы на всю высоту»
   ========================================================================== */
(function () {
  'use strict';

  const CB = window.CapriBackpack;
  const store = CB.createStore();
  const shell = document.getElementById('bp-shell');

  const stage = CB.initStage({
    activeId: 'v4',
    store
  });

  document.getElementById('v4-add-file').innerHTML = CB.icons.plus();
  document.getElementById('v4-capture').innerHTML = CB.icons.clipboard();
  document.getElementById('v4-close').innerHTML = CB.icons.close();
  document.getElementById('v4-search-icon').innerHTML = CB.icons.search();
  document.querySelector('#v4-group-stepper [data-step="prev"]').innerHTML = CB.icons.chevLeft();
  document.querySelector('#v4-group-stepper [data-step="next"]').innerHTML = CB.icons.chevRight();

  const CHANNELS = [
    { value: 'all', label: 'Все' },
    { value: 'pinned', label: 'Закреп' },
    { value: 'media', label: 'Медиа' },
    { value: 'text', label: 'Текст' },
    { value: 'link', label: 'Ссылки' },
    { value: 'file', label: 'Файлы' }
  ];

  const countEl = document.getElementById('v4-count');
  const weightEl = document.getElementById('v4-weight');
  const channelsEl = document.getElementById('v4-channels');
  const searchEl = document.getElementById('v4-search');
  const searchClearEl = document.getElementById('v4-search-clear');
  const groupsEl = document.getElementById('v4-groups');
  const stripEl = document.getElementById('v4-active-strip');
  const fileInput = document.getElementById('v4-file-input');

  let channelIdx = 0;
  let groupBy = 'kind';
  let selectedId = store.getItems()[0]?.id || null;
  const collapsedGroups = new Set();

  function channelCount(val) {
    const all = store.getItems();
    if (val === 'all') return all.length;
    if (val === 'pinned') return all.filter((i) => i.pinned).length;
    return all.filter((i) => i.kind === val).length;
  }

  channelsEl.addEventListener('wheel', (event) => {
    event.preventDefault();
    channelIdx = (channelIdx + (event.deltaY > 0 ? 1 : -1) + CHANNELS.length) % CHANNELS.length;
    render();
  }, { passive: false });

  CB.bindStepper(
    document.getElementById('v4-group-stepper'),
    [
      { value: 'kind', label: 'По типу' },
      { value: 'tag', label: 'По тегам' },
      { value: 'date', label: 'По дате' }
    ],
    (opt) => {
      groupBy = opt.value;
      collapsedGroups.clear();
      render();
    }
  );

  document.getElementById('v4-add-file').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const added = store.addFiles(fileInput.files);
    fileInput.value = '';
    if (added.length) {
      selectedId = added[0].id;
      render();
      CB.showToast(shell, `+${added.length}`);
    }
  });

  document.getElementById('v4-capture').addEventListener('click', () => {
    const item = store.addMockClipboard();
    selectedId = item.id;
    render();
    CB.showToast(shell, `+ ${item.name}`);
  });

  document.getElementById('v4-close').addEventListener('click', () => stage.closeShell());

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

  function buildGroups(visible) {
    const groups = new Map();
    const push = (key, title, item) => {
      if (!groups.has(key)) groups.set(key, { key, title, items: [] });
      groups.get(key).items.push(item);
    };

    if (groupBy === 'kind') {
      visible.forEach((item) => {
        if (item.pinned && CHANNELS[channelIdx].value !== 'pinned') {
          push('pinned', 'Закреплённые', item);
        } else {
          push(item.kind, CB.kindLabel(item.kind), item);
        }
      });
    } else if (groupBy === 'tag') {
      visible.forEach((item) => {
        const mainTag = item.tags?.[0];
        if (mainTag) push(`tag:${mainTag}`, `#${mainTag}`, item);
        else push('tag:none', 'Без тегов', item);
      });
    } else {
      const nowDay = new Date().toDateString();
      const yestDay = new Date(Date.now() - 86400000).toDateString();
      visible.forEach((item) => {
        const day = new Date(item.created).toDateString();
        if (day === nowDay) push('today', 'Сегодня', item);
        else if (day === yestDay) push('yesterday', 'Вчера', item);
        else push('earlier', 'Ранее', item);
      });
    }

    return Array.from(groups.values());
  }

  function renderChannels() {
    channelsEl.replaceChildren();
    CHANNELS.forEach((ch, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `v4-channel${idx === channelIdx ? ' is-active' : ''}`;
      btn.setAttribute('aria-pressed', String(idx === channelIdx));
      btn.innerHTML = `<span>${ch.label}</span><span class="v4-channel__num">${channelCount(ch.value)}</span>`;
      btn.addEventListener('click', () => {
        channelIdx = idx;
        render();
      });
      channelsEl.appendChild(btn);
    });
  }

  function renderStrip(item) {
    if (!item) {
      stripEl.innerHTML = '<span></span><div class="v4-active-strip__info"><strong>Пусто</strong></div><div class="v4-active-strip__btns"></div>';
      return;
    }

    const thumbHtml = item.kind === 'media' && item.preview
      ? `<img src="${CB.escapeHtml(item.preview)}" alt="">`
      : CB.kindIcon(item.kind);

    stripEl.innerHTML = `
      <div class="v4-active-strip__thumb">${thumbHtml}</div>
      <div class="v4-active-strip__info">
        <strong title="${CB.escapeHtml(item.name)}">${CB.escapeHtml(item.name)} · ${CB.formatBytes(item.bytes)}</strong>
        <input class="v4-active-strip__tags" type="text" value="${CB.escapeHtml((item.tags || []).join(', '))}" placeholder="#теги" aria-label="Теги">
      </div>
      <div class="v4-active-strip__btns">
        <button type="button" class="bp-btn is-green" data-strip="take">В чат →</button>
        <button type="button" class="bp-btn" data-strip="copy" title="Скопировать">${CB.icons.copy()}</button>
        <button type="button" class="bp-btn is-pin${item.pinned ? ' is-active' : ''}" data-strip="pin" title="Закрепить">${CB.icons.pin()}</button>
        <button type="button" class="bp-btn is-danger" data-strip="del" title="Удалить">${CB.icons.trash()}</button>
      </div>
    `;

    stripEl.querySelector('.v4-active-strip__tags').addEventListener('change', (event) => {
      store.updateTags(item.id, event.target.value);
      render();
    });
    stripEl.querySelector('[data-strip="take"]').addEventListener('click', () => takeItem(item));
    stripEl.querySelector('[data-strip="copy"]').addEventListener('click', () => {
      CB.copyChipText(item);
      CB.showToast(shell, 'Скопировано');
    });
    stripEl.querySelector('[data-strip="pin"]').addEventListener('click', () => {
      store.togglePin(item.id);
      render();
    });
    stripEl.querySelector('[data-strip="del"]').addEventListener('click', () => {
      store.remove(item.id);
      render();
    });
  }

  function render() {
    const all = store.getItems();
    const curCh = CHANNELS[channelIdx];
    renderChannels();

    countEl.textContent = `${all.length} ЧИП.`;
    weightEl.textContent = `ВЕС: ${CB.formatBytes(store.totalBytes())}`;

    const visible = store.filter({ kind: curCh.value, query: searchEl.value });
    if (!visible.some((entry) => entry.id === selectedId)) {
      selectedId = visible[0]?.id || null;
    }

    groupsEl.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'v4-empty';
      empty.textContent = all.length ? 'В канале пусто' : 'Пусто';
      groupsEl.appendChild(empty);
      renderStrip(null);
      return;
    }

    const groups = buildGroups(visible);
    groups.forEach((group) => {
      const sec = document.createElement('section');
      const isCollapsed = collapsedGroups.has(group.key);
      sec.className = `v4-group${isCollapsed ? ' is-collapsed' : ''}`;

      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'v4-group__head';
      head.innerHTML = `
        <span>${isCollapsed ? '▸' : '▾'} ${CB.escapeHtml(group.title)}</span>
        <span class="v4-group__count">${group.items.length}</span>
      `;
      head.addEventListener('click', () => {
        if (collapsedGroups.has(group.key)) collapsedGroups.delete(group.key);
        else collapsedGroups.add(group.key);
        render();
      });

      const rows = document.createElement('div');
      rows.className = 'v4-group__rows';

      group.items.forEach((item) => {
        const row = document.createElement('div');
        row.className = `v4-row${item.id === selectedId ? ' is-active' : ''}`;
        row.dataset.kind = item.kind;

        const thumbHtml = item.kind === 'media' && item.preview
          ? `<img src="${CB.escapeHtml(item.preview)}" alt="">`
          : CB.kindIcon(item.kind);

        const titleText = item.kind === 'text' ? item.text.split(/\r?\n/)[0] || item.name : item.name;
        const firstTag = item.tags?.[0] ? `#${item.tags[0]}` : '';

        row.innerHTML = `
          <div class="v4-row__thumb">${thumbHtml}</div>
          <div class="v4-row__main">
            <span class="bp-kind-badge">${CB.badgeText(item)}</span>
            <span class="v4-row__name" title="${CB.escapeHtml(titleText)}">${CB.escapeHtml(titleText)}</span>
            ${firstTag ? `<span class="v4-row__tag">${CB.escapeHtml(firstTag)}</span>` : ''}
          </div>
          <span class="v4-row__size">${CB.formatBytes(item.bytes)}</span>
          <button type="button" class="v4-row__take">В чат →</button>
        `;

        row.querySelector('.v4-row__take').addEventListener('click', (event) => {
          event.stopPropagation();
          takeItem(item);
        });
        row.addEventListener('click', () => {
          selectedId = item.id;
          render();
        });
        row.addEventListener('dblclick', () => takeItem(item));

        rows.appendChild(row);
      });

      sec.append(head, rows);
      groupsEl.appendChild(sec);
    });

    renderStrip(visible.find((entry) => entry.id === selectedId) || visible[0]);
  }

  render();
})();
