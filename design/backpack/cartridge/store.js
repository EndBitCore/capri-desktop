/* ==========================================================================
   CAPRI // CARTRIDGE BACKPACK — Folder-based Store (Zero Tags, file:// safe)
   ========================================================================== */
(function () {
  'use strict';

  const WIZARD_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges">' +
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

  const PALETTE_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110">' +
    '<rect width="160" height="110" fill="#0e0916"/>' +
    '<polygon points="0,0 74,0 52,110 0,110" fill="#f51657"/>' +
    '<polygon points="62,0 118,0 96,110 40,110" fill="#6e2bff"/>' +
    '<polygon points="106,0 160,0 160,110 84,110" fill="#26ff7a"/>' +
    '<rect x="14" y="76" width="132" height="20" fill="#07050b" opacity="0.88"/>' +
    '<text x="22" y="90" fill="#f8eef3" font-family="monospace" font-size="10">#F51657 · #6E2BFF · #26FF7A</text>' +
    '</svg>'
  );

  const MOCK_CLIPBOARD_POOL = [
    {
      name: 'Заметка: хоткеи Капри.txt',
      kind: 'text',
      text: 'Ctrl+Alt+C — свернуть в биочип\nCtrl+Пробел — быстрый чат\nF8 — стоп действий ПК',
      bytes: 412
    },
    {
      name: 'github.com/capri/shaders-ui',
      kind: 'link',
      text: 'https://github.com/capri/shaders-ui',
      bytes: 96
    },
    {
      name: 'Схема неона.png',
      kind: 'media',
      text: '',
      bytes: 94200,
      preview: PALETTE_SVG
    }
  ];

  const NOW = Date.now();
  const DAY = 86400000;

  function createInitialFolders() {
    return [
      { id: 'f-inbox', name: 'Общая' },
      { id: 'f-refs', name: 'Рефы' },
      { id: 'f-code', name: 'Код' }
    ];
  }

  function createInitialItems() {
    return [
      {
        id: 'chip-wizard',
        folderId: 'f-inbox',
        name: 'Пиксельный волшебник.png',
        kind: 'media',
        text: '',
        bytes: 145408,
        created: NOW - 15 * 60000,
        pinned: true,
        preview: WIZARD_SVG
      },
      {
        id: 'chip-storage',
        folderId: 'f-inbox',
        name: 'storage.txt',
        kind: 'text',
        text: 'storage\n\nconst stash = createBackpackStore();\nstash.withdraw(chip.id); // выдать в диалог',
        bytes: 1420,
        created: NOW - 52 * 60000,
        pinned: true
      },
      {
        id: 'chip-pdf',
        folderId: 'f-inbox',
        name: 'capri-brief-v2.pdf',
        kind: 'file',
        text: '',
        bytes: 2516582,
        created: NOW - 3 * DAY,
        pinned: false
      },
      {
        id: 'chip-capri',
        folderId: 'f-refs',
        name: 'capri-face-calm.png',
        kind: 'media',
        text: '',
        bytes: 223232,
        created: NOW - 3 * 3600000,
        pinned: true,
        preview: '../../../assets/capri/face-calm.png'
      },
      {
        id: 'chip-palette',
        folderId: 'f-refs',
        name: 'Палитра неона.png',
        kind: 'media',
        text: '',
        bytes: 94200,
        created: NOW - 6 * 3600000,
        pinned: false,
        preview: PALETTE_SVG
      },
      {
        id: 'chip-link',
        folderId: 'f-code',
        name: 'docs.electronjs.org/native-drag',
        kind: 'link',
        text: 'https://www.electronjs.org/docs/latest/tutorial/native-file-drag-drop',
        bytes: 84,
        created: NOW - DAY,
        pinned: false
      },
      {
        id: 'chip-prompt',
        folderId: 'f-code',
        name: 'Промпт для ревью UI.txt',
        kind: 'text',
        text: 'Проверь отступы, контраст текста и отсутствие чужих оттенков вне палитры #0E0916 / #F51657 / #26FF7A.',
        bytes: 620,
        created: NOW - DAY - 4 * 3600000,
        pinned: false
      },
      {
        id: 'chip-json',
        folderId: 'f-code',
        name: 'tokens-backup.json',
        kind: 'file',
        text: '',
        bytes: 18432,
        created: NOW - 5 * DAY,
        pinned: false
      }
    ];
  }

  function createCartridgeStore() {
    let folders = createInitialFolders();
    let items = createInitialItems();
    let clipCounter = 0;

    function getFolders() {
      return folders.map((f) => ({ ...f }));
    }

    function getFolder(id) {
      return folders.find((f) => f.id === id) || null;
    }

    function getItems() {
      return items.slice();
    }

    function getById(id) {
      return items.find((entry) => entry.id === id) || null;
    }

    function getFolderCount(folderId) {
      return items.filter((item) => item.folderId === folderId).length;
    }

    function getFolderCountsByKind(folderId) {
      const counts = { all: 0, media: 0, text: 0, link: 0, file: 0 };
      items.forEach((item) => {
        if (item.folderId !== folderId) return;
        counts.all += 1;
        if (counts[item.kind] !== undefined) counts[item.kind] += 1;
      });
      return counts;
    }

    function createFolder(rawName) {
      const clean = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      if (!clean) return null;
      const exists = folders.some((f) => f.name.toLowerCase() === clean.toLowerCase());
      let name = clean;
      if (exists) {
        let suffix = 2;
        while (folders.some((f) => f.name.toLowerCase() === `${clean} ${suffix}`.toLowerCase())) {
          suffix += 1;
        }
        name = `${clean.slice(0, 20)} ${suffix}`.trim();
      }
      const folder = { id: `f-${Date.now()}-${folders.length + 1}`, name };
      folders.push(folder);
      return { ...folder };
    }

    function renameFolder(id, rawName) {
      const folder = getFolder(id);
      if (!folder) return false;
      const clean = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      if (!clean) return false;
      folder.name = clean;
      return true;
    }

    function deleteFolder(id) {
      if (folders.length <= 1) return { ok: false, fallbackFolderId: id };
      const target = getFolder(id);
      if (!target) return { ok: false, fallbackFolderId: folders[0].id };
      folders = folders.filter((f) => f.id !== id);
      const fallbackFolderId = folders[0].id;
      items.forEach((item) => {
        if (item.folderId === id) item.folderId = fallbackFolderId;
      });
      return { ok: true, fallbackFolderId };
    }

    function moveToFolder(chipId, targetFolderId) {
      const item = getById(chipId);
      const target = getFolder(targetFolderId);
      if (!item || !target) return false;
      item.folderId = targetFolderId;
      return true;
    }

    function filter(opts) {
      const folderId = opts?.folderId;
      const kind = opts?.kind || 'all';
      const query = String(opts?.query || '').toLowerCase().trim();
      const filtered = items.filter((item) => {
        if (folderId && item.folderId !== folderId) return false;
        if (kind !== 'all' && item.kind !== kind) return false;
        if (!query) return true;
        return `${item.name} ${item.text || ''}`.toLowerCase().includes(query);
      });
      return filtered.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    }

    function togglePin(id) {
      const item = getById(id);
      if (!item) return false;
      item.pinned = !item.pinned;
      return item.pinned;
    }

    function take(id) {
      const item = getById(id);
      return item ? { ...item } : null;
    }

    function remove(id) {
      items = items.filter((entry) => entry.id !== id);
    }

    function reorder(fromId, beforeId) {
      if (!fromId || !beforeId || fromId === beforeId) return;
      const fromIndex = items.findIndex((item) => item.id === fromId);
      if (fromIndex < 0) return;
      const [moved] = items.splice(fromIndex, 1);
      const toIndex = items.findIndex((item) => item.id === beforeId);
      if (toIndex < 0) items.push(moved);
      else items.splice(toIndex, 0, moved);
    }

    function addMockClipboard(folderId) {
      const tpl = MOCK_CLIPBOARD_POOL[clipCounter % MOCK_CLIPBOARD_POOL.length];
      clipCounter += 1;
      const item = {
        id: `chip-clip-${Date.now()}-${clipCounter}`,
        folderId: folderId || folders[0].id,
        name: tpl.name,
        kind: tpl.kind,
        text: tpl.text,
        bytes: tpl.bytes,
        created: Date.now(),
        pinned: false,
        preview: tpl.preview || ''
      };
      items.unshift(item);
      return item;
    }

    function addFiles(fileList, folderId) {
      const files = Array.from(fileList || []);
      if (!files.length) return [];
      const added = [];
      files.forEach((file, idx) => {
        const isMedia = /\.(png|jpe?g|gif|webp|bmp|svg|mp4|webm|mov)$/i.test(file.name);
        const isText = /\.(txt|md|json|js|ts|css|html)$/i.test(file.name);
        const item = {
          id: `chip-file-${Date.now()}-${idx}`,
          folderId: folderId || folders[0].id,
          name: file.name,
          kind: isMedia ? 'media' : isText ? 'text' : 'file',
          text: isText ? `Содержимое файла ${file.name} (${window.CapriBackpack.formatBytes(file.size)})` : '',
          bytes: file.size || 1024,
          created: Date.now(),
          pinned: false,
          preview: isMedia ? URL.createObjectURL(file) : ''
        };
        items.unshift(item);
        added.push(item);
      });
      return added;
    }

    function totalBytes(folderId) {
      return items
        .filter((item) => !folderId || item.folderId === folderId)
        .reduce((sum, item) => sum + (item.bytes || 0), 0);
    }

    return {
      getFolders,
      getFolder,
      getItems,
      getById,
      getFolderCount,
      getFolderCountsByKind,
      createFolder,
      renameFolder,
      deleteFolder,
      moveToFolder,
      filter,
      togglePin,
      take,
      remove,
      reorder,
      addMockClipboard,
      addFiles,
      totalBytes
    };
  }

  window.CapriBackpack = Object.assign(window.CapriBackpack || {}, {
    createCartridgeStore
  });
})();
