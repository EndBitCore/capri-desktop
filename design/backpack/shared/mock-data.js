/* ==========================================================================
   CAPRI // BACKPACK — Mock Store & Realistic Demo Dataset (file:// safe)
   ========================================================================== */
(function () {
  'use strict';

  const WIZARD_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges">' +
    '<rect width="24" height="24" fill="#171024"/>' +
    '<rect x="11" y="3" width="2" height="2" fill="#2b59c3"/>' +
    '<rect x="9" y="5" width="6" height="2" fill="#2b59c3"/>' +
    '<rect x="8" y="7" width="8" height="2" fill="#3a7ca5"/>' +
    '<rect x="6" y="9" width="12" height="2" fill="#2b59c3"/>' +
    '<rect x="8" y="11" width="8" height="6" fill="#f27457"/>' +
    '<rect x="7" y="13" width="1" height="3" fill="#f27457"/>' +
    '<rect x="16" y="13" width="1" height="3" fill="#f27457"/>' +
    '<rect x="10" y="13" width="1" height="2" fill="#07050b"/>' +
    '<rect x="13" y="13" width="1" height="2" fill="#07050b"/>' +
    '<rect x="9" y="17" width="2" height="3" fill="#f27457"/>' +
    '<rect x="13" y="17" width="2" height="3" fill="#f27457"/>' +
    '<rect x="18" y="10" width="1" height="6" fill="#a86a3d"/>' +
    '<rect x="18" y="8" width="2" height="2" fill="#ffd166"/>' +
    '<rect x="20" y="6" width="1" height="1" fill="#26ff7a"/>' +
    '</svg>'
  );

  const MOCK_CLIPBOARD_POOL = [
    {
      name: 'Заметка: хоткеи Капри.txt',
      kind: 'text',
      text: 'Ctrl+Alt+C — свернуть в биочип\nCtrl+Пробел — быстрый чат\nF8 — стоп действий ПК',
      bytes: 412,
      tags: ['шпаргалка', 'капри']
    },
    {
      name: 'https://github.com/capri/shaders-ui',
      kind: 'link',
      text: 'https://github.com/capri/shaders-ui',
      bytes: 96,
      tags: ['код', 'ui']
    },
    {
      name: 'Палитра неона.png',
      kind: 'media',
      text: '',
      bytes: 94200,
      tags: ['цвета', 'арт'],
      preview: 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110">' +
        '<rect width="160" height="110" fill="#0e0916"/>' +
        '<polygon points="0,0 74,0 52,110 0,110" fill="#f51657"/>' +
        '<polygon points="62,0 118,0 96,110 40,110" fill="#6e2bff"/>' +
        '<polygon points="106,0 160,0 160,110 84,110" fill="#26ff7a"/>' +
        '<rect x="14" y="76" width="132" height="20" fill="#07050b" opacity="0.88"/>' +
        '<text x="22" y="90" fill="#f8eef3" font-family="monospace" font-size="10">#F51657 · #6E2BFF · #26FF7A</text>' +
        '</svg>'
      )
    }
  ];

  const NOW = Date.now();
  const DAY = 86400000;

  function createInitialItems() {
    return [
      {
        id: 'chip-wizard',
        name: 'Пиксельный волшебник.png',
        kind: 'media',
        text: '',
        bytes: 145408,
        tags: ['спрайт', 'арт'],
        created: NOW - 15 * 60000,
        pinned: true,
        preview: WIZARD_SVG
      },
      {
        id: 'chip-storage',
        name: 'storage.txt',
        kind: 'text',
        text: 'storage\n\nconst stash = createBackpackStore();\nstash.withdraw(chip.id); // выдать в диалог',
        bytes: 1420,
        tags: ['код', 'бэк'],
        created: NOW - 52 * 60000,
        pinned: true
      },
      {
        id: 'chip-capri',
        name: 'capri-face-calm.png',
        kind: 'media',
        text: '',
        bytes: 223232,
        tags: ['капри', 'реф'],
        created: NOW - 3 * 3600000,
        pinned: false,
        preview: '../../../assets/capri/face-calm.png'
      },
      {
        id: 'chip-link',
        name: 'docs.electronjs.org/native-drag',
        kind: 'link',
        text: 'https://www.electronjs.org/docs/latest/tutorial/native-file-drag-drop',
        bytes: 84,
        tags: ['electron', 'док'],
        created: NOW - DAY,
        pinned: false
      },
      {
        id: 'chip-prompt',
        name: 'Промпт для ревью UI.txt',
        kind: 'text',
        text: 'Проверь отступы, контраст текста и отсутствие чужих оттенков вне палитры #0E0916 / #F51657 / #26FF7A.',
        bytes: 620,
        tags: ['промпт', 'ui'],
        created: NOW - DAY - 4 * 3600000,
        pinned: false
      },
      {
        id: 'chip-pdf',
        name: 'capri-brief-v2.pdf',
        kind: 'file',
        text: '',
        bytes: 2516582,
        tags: ['док', 'дизайн'],
        created: NOW - 3 * DAY,
        pinned: false
      },
      {
        id: 'chip-json',
        name: 'tokens-backup.json',
        kind: 'file',
        text: '',
        bytes: 18432,
        tags: ['тема'],
        created: NOW - 5 * DAY,
        pinned: false
      }
    ];
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} Б`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} КБ`;
    return `${(n / (1024 * 1024)).toFixed(1)} МБ`;
  }

  function formatDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  }

  function kindLabel(kind) {
    return {
      media: 'МЕДИА',
      text: 'ТЕКСТ',
      link: 'ССЫЛКА',
      file: 'ФАЙЛ'
    }[kind] || 'ЧИП';
  }

  function badgeText(item) {
    if (item.kind === 'link') return 'URL';
    if (item.kind === 'text') return 'TXT';
    const ext = (item.name.split('.').pop() || '').toUpperCase().slice(0, 4);
    return ext || (item.kind === 'media' ? 'IMG' : 'FILE');
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function createStore() {
    let items = createInitialItems();
    let watch = true;
    let keepOnTake = true;
    let clipCounter = 0;
    const listeners = new Set();

    function notify(reason) {
      listeners.forEach((fn) => fn(reason));
    }

    function getItems() {
      return items.slice();
    }

    function getById(id) {
      return items.find((entry) => entry.id === id) || null;
    }

    function filter(opts) {
      const kind = opts?.kind || 'all';
      const query = String(opts?.query || '').toLowerCase().replace(/^#/, '').trim();
      const filtered = items.filter((item) => {
        if (kind === 'pinned' && !item.pinned) return false;
        if (kind !== 'all' && kind !== 'pinned' && item.kind !== kind) return false;
        if (!query) return true;
        const haystack = [item.name, item.text, ...(item.tags || [])].join(' ').toLowerCase();
        return haystack.includes(query);
      });
      return filtered.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    }

    function toggleWatch(next) {
      watch = typeof next === 'boolean' ? next : !watch;
      notify('watch');
      return watch;
    }

    function toggleKeepMode() {
      keepOnTake = !keepOnTake;
      notify('mode');
      return keepOnTake;
    }

    function togglePin(id) {
      const item = getById(id);
      if (!item) return false;
      item.pinned = !item.pinned;
      notify('pin');
      return item.pinned;
    }

    function take(id) {
      const item = getById(id);
      if (!item) return null;
      const copyItem = { ...item };
      if (!keepOnTake && !item.pinned) {
        items = items.filter((entry) => entry.id !== id);
      }
      notify('take');
      return copyItem;
    }

    function remove(id) {
      items = items.filter((entry) => entry.id !== id);
      notify('remove');
    }

    function updateTags(id, raw) {
      const item = getById(id);
      if (!item) return [];
      item.tags = String(raw || '')
        .split(/[,#]/)
        .map((tag) => tag.trim().slice(0, 28))
        .filter(Boolean)
        .slice(0, 12);
      notify('tags');
      return item.tags;
    }

    function reorder(fromId, beforeId) {
      if (!fromId || !beforeId || fromId === beforeId) return;
      const fromIndex = items.findIndex((item) => item.id === fromId);
      if (fromIndex < 0) return;
      const [moved] = items.splice(fromIndex, 1);
      const toIndex = items.findIndex((item) => item.id === beforeId);
      if (toIndex < 0) items.push(moved);
      else items.splice(toIndex, 0, moved);
      notify('reorder');
    }

    function addMockClipboard() {
      const tpl = MOCK_CLIPBOARD_POOL[clipCounter % MOCK_CLIPBOARD_POOL.length];
      clipCounter += 1;
      const item = {
        id: `chip-clip-${Date.now()}-${clipCounter}`,
        name: tpl.name,
        kind: tpl.kind,
        text: tpl.text,
        bytes: tpl.bytes,
        tags: tpl.tags.slice(),
        created: Date.now(),
        pinned: false,
        preview: tpl.preview || ''
      };
      items.unshift(item);
      notify('add');
      return item;
    }

    function addFiles(fileList) {
      const files = Array.from(fileList || []);
      if (!files.length) return [];
      const added = [];
      files.forEach((file, idx) => {
        const isMedia = /\.(png|jpe?g|gif|webp|bmp|svg|mp4|webm|mov)$/i.test(file.name);
        const isText = /\.(txt|md|json|js|ts|css|html)$/i.test(file.name);
        const item = {
          id: `chip-file-${Date.now()}-${idx}`,
          name: file.name,
          kind: isMedia ? 'media' : isText ? 'text' : 'file',
          text: isText ? `Содержимое файла ${file.name} (${formatBytes(file.size)})` : '',
          bytes: file.size || 1024,
          tags: [isMedia ? 'дроп' : 'файл'],
          created: Date.now(),
          pinned: false,
          preview: isMedia ? URL.createObjectURL(file) : ''
        };
        items.unshift(item);
        added.push(item);
      });
      notify('add');
      return added;
    }

    function allTags() {
      const map = new Map();
      items.forEach((item) => {
        (item.tags || []).forEach((tag) => {
          map.set(tag, (map.get(tag) || 0) + 1);
        });
      });
      return Array.from(map.entries()).map(([tag, count]) => ({ tag, count }));
    }

    function totalBytes() {
      return items.reduce((sum, item) => sum + (item.bytes || 0), 0);
    }

    return {
      getItems,
      getById,
      filter,
      isWatching: () => watch,
      isKeepMode: () => keepOnTake,
      toggleWatch,
      toggleKeepMode,
      togglePin,
      take,
      remove,
      updateTags,
      reorder,
      addMockClipboard,
      addFiles,
      allTags,
      totalBytes,
      subscribe: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      }
    };
  }

  window.CapriBackpack = Object.assign(window.CapriBackpack || {}, {
    createStore,
    formatBytes,
    formatDate,
    kindLabel,
    badgeText,
    escapeHtml
  });
})();
