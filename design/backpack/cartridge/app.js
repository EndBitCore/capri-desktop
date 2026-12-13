/* ==========================================================================
   CAPRI // ЧИП ДАННЫХ — Полный функционал рюкзака + Persona SFX & Фон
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

  // ---------- Мягкий Web Audio SFX ----------
  const sfx = {
    ctx: null,
    comp: null,
    last: {},
    ac() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          this.ctx = new AC();
          this.comp = this.ctx.createDynamicsCompressor();
          const g = this.ctx.createGain();
          g.gain.value = 0.34;
          this.comp.connect(g).connect(this.ctx.destination);
        } catch (e) {
          return null;
        }
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    },
    gate(k, ms) {
      const now = performance.now();
      if (now - (this.last[k] || 0) < ms) return false;
      this.last[k] = now;
      return true;
    },
    tone(f0, f1, dur, vol, type, at) {
      const ctx = this.ac();
      if (!ctx) return;
      const t = ctx.currentTime + (at || 0);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.035, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(lp).connect(g).connect(this.comp);
      o.start(t);
      o.stop(t + dur + 0.02);
    },
    hover() {
      if (!this.gate('h', 65)) return;
      this.tone(1080, 1340, 0.032, 0.012, 'sine', 0);
    },
    click() {
      if (!this.gate('c', 55)) return;
      this.tone(540, 810, 0.055, 0.035, 'triangle', 0);
      this.tone(1060, 1060, 0.045, 0.02, 'sine', 0.02);
    },
    boot() {
      if (!this.gate('b', 300)) return;
      this.tone(180, 620, 0.2, 0.04, 'sine', 0);
      this.tone(920, 1240, 0.12, 0.025, 'triangle', 0.1);
    }
  };

  // ---------- Элементы DOM (все контракты сохранены) ----------
  const shell = document.getElementById('ct-shell');
  const winEl = document.getElementById('ct-window');
  const reopenBtn = document.getElementById('ct-reopen');
  const countEl = document.getElementById('ct-count');
  const folderStepperEl = document.getElementById('ct-folder-stepper');
  const folderPrevBtn = folderStepperEl.querySelector('[data-step="prev"]');
  const folderNextBtn = folderStepperEl.querySelector('[data-step="next"]');
  const folderValBtn = folderStepperEl.querySelector('.bp-stepper__val');
  const folderPipsEl = folderStepperEl.querySelector('.bp-stepper__pips');
  const addFileBtn = document.getElementById('ct-add-file');
  const newFolderBtn = document.getElementById('ct-new-folder');
  const captureBtn = document.getElementById('ct-capture');
  const pinBtn = document.getElementById('ct-pin');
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
  addFileBtn.innerHTML = CB.icons.folder();
  newFolderBtn.innerHTML = CB.icons.plus();
  captureBtn.innerHTML = CB.icons.clipboard();
  pinBtn.innerHTML = CB.icons.pin();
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
  let isPinned = false;

  // ---------- Потусторонний фон (liminal canvas) ----------
  const canvas = document.getElementById('liminal-canvas');
  const cctx = canvas?.getContext('2d');
  let particles = [];
  let lastFrame = 0;

  function initParticles() {
    if (!canvas) return;
    const w = (canvas.width = canvas.offsetWidth || 580);
    const h = (canvas.height = canvas.offsetHeight || 282);
    const colors = [
      'rgba(245,22,87,0.30)',
      'rgba(38,255,122,0.22)',
      'rgba(110,43,255,0.36)',
      'rgba(248,238,243,0.16)'
    ];
    particles = Array.from({ length: 24 }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 14,
      size: 2 + Math.random() * 5,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.9,
      color: colors[i % colors.length],
      shard: i % 3 === 0
    }));
  }

  function drawLiminal(now) {
    if (cctx && now - lastFrame >= 1000 / 24) {
      const dt = Math.min(0.08, (now - (lastFrame || now)) / 1000);
      lastFrame = now;
      const w = canvas.width;
      const h = canvas.height;
      cctx.clearRect(0, 0, w, h);

      particles.forEach((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y < -20) { p.y = h + 20; p.x = Math.random() * w; }
        if (p.x < -20) p.x = w + 20;
        if (p.x > w + 20) p.x = -20;

        cctx.save();
        cctx.translate(p.x, p.y);
        cctx.rotate(p.rot);
        cctx.fillStyle = p.color;
        if (p.shard) {
          cctx.beginPath();
          cctx.moveTo(0, -p.size * 1.4);
          cctx.lineTo(p.size * 0.65, 0);
          cctx.lineTo(0, p.size * 1.4);
          cctx.lineTo(-p.size * 0.65, 0);
          cctx.closePath();
          cctx.fill();
        } else {
          cctx.fillRect(-p.size * 0.4, -p.size * 0.4, p.size * 0.8, p.size * 0.8);
        }
        cctx.restore();
      });
    }
    requestAnimationFrame(drawLiminal);
  }

  // ---------- Размеры: пресеты + живой ресайз за угол ----------
  function applyShellSize(w, h) {
    shell.style.width = `${w}px`;
    shell.style.height = `${h}px`;
    requestAnimationFrame(initParticles);
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      presetBtns.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      applyShellSize(Number(btn.dataset.w), Number(btn.dataset.h));
      sfx.click();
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
    const maxW = Math.min(860, window.innerWidth - 24);
    const maxH = Math.min(540, window.innerHeight - 96);

    shell.classList.add('is-resizing');
    presetBtns.forEach((b) => b.classList.remove('is-active'));
    resizeHandleEl.setPointerCapture(event.pointerId);

    const onMove = (moveEvt) => {
      const w = Math.round(Math.max(390, Math.min(maxW, startW + (moveEvt.clientX - startX))));
      const h = Math.round(Math.max(230, Math.min(maxH, startH + (moveEvt.clientY - startY))));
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

  // ---------- Папки: клик по названию или "+" открывает меню папок ----------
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
    sfx.click();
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
    sfx.click();
    renderFolderMenu();
  });

  newFolderBtn.addEventListener('mouseenter', () => sfx.hover());
  newFolderBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    closePopovers();
    folderMenuOpen = true;
    folderStepperEl.classList.add('is-open');
    folderValBtn.setAttribute('aria-expanded', 'true');
    sfx.click();
    renderFolderMenu();
    const inp = folderMenuEl.querySelector('[data-fm="add-form"] input');
    if (inp) setTimeout(() => inp.focus(), 10);
  });

  // ---------- Действия шапки: Папка (добавить файлы), Буфер, Закреп, Закрыть ----------
  addFileBtn.addEventListener('mouseenter', () => sfx.hover());
  addFileBtn.addEventListener('click', () => {
    sfx.click();
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const added = store.addFiles(fileInput.files, activeFolderId);
    fileInput.value = '';
    if (added.length) {
      selectedId = added[0].id;
      sfx.click();
      render();
      CB.showToast(shell, `+${added.length}`);
    }
  });

  captureBtn.addEventListener('mouseenter', () => sfx.hover());
  captureBtn.addEventListener('click', () => {
    const item = store.addMockClipboard(activeFolderId);
    selectedId = item.id;
    sfx.click();
    render();
    CB.showToast(shell, `+ ${item.name}`);
  });

  pinBtn.addEventListener('mouseenter', () => sfx.hover());
  pinBtn.addEventListener('click', () => {
    isPinned = !isPinned;
    pinBtn.classList.toggle('is-pinned', isPinned);
    pinBtn.setAttribute('aria-pressed', String(isPinned));
    shell.classList.toggle('is-pinned', isPinned);
    sfx.click();
    CB.showToast(shell, isPinned ? 'Окно закреплено' : 'Закрепление снято');
  });

  closeBtn.addEventListener('mouseenter', () => sfx.hover());
  closeBtn.addEventListener('click', () => {
    closePopovers();
    sfx.click();
    shell.classList.add('is-closed');
    reopenBtn.hidden = false;
  });

  reopenBtn.addEventListener('click', () => {
    shell.classList.remove('is-closed');
    reopenBtn.hidden = true;
    if (winEl) {
      winEl.classList.remove('is-booting');
      void winEl.offsetWidth;
      winEl.classList.add('is-booting');
      setTimeout(() => winEl.classList.remove('is-booting'), 460);
    }
    sfx.boot();
  });

  searchEl.addEventListener('input', () => {
    searchClearEl.hidden = !searchEl.value;
    render();
  });

  searchClearEl.addEventListener('click', () => {
    searchEl.value = '';
    searchClearEl.hidden = true;
    sfx.click();
    render();
    searchEl.focus();
  });

  deckEl.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    deckEl.scrollLeft += event.deltaY;
  }, { passive: false });

  scrollLeftBtn.addEventListener('click', () => { sfx.click(); deckEl.scrollLeft -= 240; });
  scrollRightBtn.addEventListener('click', () => { sfx.click(); deckEl.scrollLeft += 240; });

  CB.attachDropZone(shell, {
    addFiles: (files) => store.addFiles(files, activeFolderId)
  }, (added) => {
    if (added.length) {
      selectedId = added[0].id;
      sfx.click();
      render();
      CB.showToast(shell, `+${added.length}`);
    }
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('.ct-popover, .ct-folder-stepper .bp-stepper__val, #ct-new-folder')) return;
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
      sfx.click();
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
    sfx.click();
    CB.showToast(shell, `В чат: ${taken.name}`);
  }

  function moveChipTo(chipId, folderId) {
    const target = store.getFolder(folderId);
    if (!target) return;
    store.moveToFolder(chipId, folderId);
    closePopovers();
    readerOpen = false;
    sfx.click();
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
      btn.addEventListener('mouseenter', () => sfx.hover());
      btn.addEventListener('click', () => {
        activeType = t.value;
        readerOpen = false;
        sfx.click();
        render();
      });
      typesEl.appendChild(btn);
    });
  }

  // ---------- Меню папок ----------
  function positionFolderMenu() {
    const shellRect = shell.getBoundingClientRect();
    const stepRect = folderStepperEl.getBoundingClientRect();
    const menuW = folderMenuEl.offsetWidth || 232;
    const top = Math.round(Math.max(40, stepRect.bottom - shellRect.top + 5));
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
            sfx.click();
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
          sfx.click();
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
      sfx.click();
      render();
      CB.showToast(shell, `Папка «${created.name}»`);
    });

    positionFolderMenu();
  }

  // ---------- Контекстное меню ПКМ ----------
  function positionContextMenu() {
    if (!ctxState) return;
    const shellRect = shell.getBoundingClientRect();
    const menuW = ctxMenuEl.offsetWidth || 196;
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
      sfx.click();
      render();
    });
    ctxMenuEl.querySelector('[data-ctx="copy"]').addEventListener('click', () => {
      CB.copyChipText(item);
      closePopovers();
      sfx.click();
      CB.showToast(shell, 'Скопировано');
    });
    ctxMenuEl.querySelector('[data-ctx="open"]').addEventListener('click', () => {
      closePopovers();
      sfx.click();
      CB.showToast(shell, `Открыто: ${item.name}`);
    });
    ctxMenuEl.querySelector('[data-ctx="pin"]').addEventListener('click', () => {
      store.togglePin(item.id);
      closePopovers();
      sfx.click();
      render();
    });
    ctxMenuEl.querySelector('[data-ctx="del"]').addEventListener('click', () => {
      store.remove(item.id);
      closePopovers();
      sfx.click();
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
      sfx.click();
      CB.showToast(shell, 'Скопировано');
    });
    readerEl.querySelector('[data-reader="close"]').addEventListener('click', () => {
      readerOpen = false;
      sfx.click();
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
          sfx.click();
          render();
        });
      } else {
        empty.textContent = 'Папка пуста — закинь файл';
      }
      deckEl.appendChild(empty);
      renderReader(null);
      return;
    }

    visible.forEach((item, idx) => {
      const wrap = document.createElement('div');
      wrap.className = `tile-wrap${item.id === selectedId ? ' is-active' : ''}`;
      wrap.style.setProperty('--i', String(idx));

      const back = document.createElement('div');
      back.className = 'tile-back';
      back.setAttribute('aria-hidden', 'true');

      const card = document.createElement('article');
      card.className = 'ct-card';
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
          <span class="ct-card__head-right">
            ${item.pinned ? `<span class="ct-card__pin" title="Закреплён">${CB.icons.pin()}</span>` : ''}
            <span class="ct-card__acts">
              <button type="button" class="ct-mini-act" data-mini="copy" title="Копировать">⧉</button>
              <button type="button" class="ct-mini-act is-del" data-mini="del" title="Удалить">✕</button>
            </span>
          </span>
        </div>
        <div class="ct-card__body">${bodyHtml}</div>
        <div class="ct-card__name" title="${CB.escapeHtml(label)}">${CB.escapeHtml(label)}</div>
      `;

      card.addEventListener('mouseenter', () => sfx.hover());
      card.addEventListener('click', (e) => {
        const mini = e.target.closest('.ct-mini-act');
        if (mini) {
          e.stopPropagation();
          if (mini.dataset.mini === 'copy') {
            CB.copyChipText(item);
            sfx.click();
            CB.showToast(shell, 'Скопировано');
          } else if (mini.dataset.mini === 'del') {
            store.remove(item.id);
            sfx.click();
            render();
          }
          return;
        }
        selectedId = item.id;
        sfx.click();
        render();
      });

      card.addEventListener('dblclick', () => {
        selectedId = item.id;
        readerOpen = true;
        sfx.click();
        render();
      });

      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        selectedId = item.id;
        closePopovers();
        ctxState = { itemId: item.id, x: event.clientX, y: event.clientY };
        sfx.click();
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
        sfx.click();
        render();
      });

      wrap.appendChild(back);
      wrap.appendChild(card);
      deckEl.appendChild(wrap);
    });

    const current = visible.find((entry) => entry.id === selectedId) || visible[0];
    renderReader(current);
    if (folderMenuOpen) renderFolderMenu();
  }

  window.addEventListener('resize', initParticles);
  initParticles();
  requestAnimationFrame(drawLiminal);
  render();
  setTimeout(() => { winEl?.classList.remove('is-booting'); }, 460);
})();
