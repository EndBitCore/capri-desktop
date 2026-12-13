export const markup="<section id=\"capriWidget\" class=\"capri-widget is-compact\" aria-label=\"Виджет заметок CAPRI\">\n      <div class=\"widget-scan\" aria-hidden=\"true\"></div>\n\n      <!-- ЕДИНАЯ ШАПКА ВИДЖЕТА (как у ТАЙМЕРЫ / ЧИП ДАННЫХ) -->\n      <header class=\"widget-head\">\n        <div class=\"widget-head-left\">\n          <span class=\"drag-dots\" aria-hidden=\"true\">\n            <i></i><i></i><i></i><i></i><i></i><i></i>\n          </span>\n          <span class=\"widget-tag\">ЗАМЕТКИ</span>\n          <span class=\"widget-count\" id=\"widgetCount\">2</span>\n        </div>\n\n        <div class=\"widget-head-right\">\n          <button type=\"button\" class=\"head-link-btn\" id=\"toggleExpandBtn\">\n            <span id=\"toggleExpandLabel\">ОТКРЫТЬ →</span>\n          </button>\n          <button type=\"button\" class=\"head-min-btn\" id=\"minOrCloseBtn\" title=\"Свернуть\" aria-label=\"Свернуть\">×</button>\n        </div>\n      </header>\n\n      <div class=\"widget-body\">\n        <!-- КОМПАКТНЫЙ ВИДЖЕТ -->\n        <div class=\"view-compact\" id=\"compactView\">\n          <div class=\"compact-inner\">\n            <div class=\"compact-well\" id=\"compactList\"></div>\n            <div class=\"compact-actions\">\n              <button type=\"button\" class=\"c-btn is-green is-full\" id=\"compactNewBtn\">\n                <svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"square\" aria-hidden=\"true\">\n                  <line x1=\"12\" y1=\"5\" x2=\"12\" y2=\"19\" />\n                  <line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\" />\n                </svg>\n                <span>Новая заметка</span>\n              </button>\n            </div>\n          </div>\n        </div>\n\n        <!-- РАСКРЫТЫЙ РЕДАКТОР -->\n        <div class=\"view-expanded\" id=\"expandedView\">\n          <div class=\"expanded-inner\">\n            <div class=\"expanded-bar\">\n              <input type=\"search\" id=\"searchInput\" class=\"capri-search\" placeholder=\"Поиск по заметкам…\" aria-label=\"Поиск по заметкам\" />\n              <div class=\"expanded-bar-right\">\n                <button type=\"button\" class=\"c-btn is-green\" id=\"expandedNewBtn\">\n                  <svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"square\" aria-hidden=\"true\">\n                    <line x1=\"12\" y1=\"5\" x2=\"12\" y2=\"19\" />\n                    <line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\" />\n                  </svg>\n                  <span>Новая заметка</span>\n                </button>\n              </div>\n            </div>\n\n            <div class=\"expanded-grid\">\n              <aside class=\"sidebar\" id=\"sidebarList\" aria-label=\"Список заметок\"></aside>\n\n              <div class=\"editor-well\">\n                <div class=\"editor-toolbar\">\n                  <div class=\"format-group\" id=\"formatToolbar\" role=\"toolbar\" aria-label=\"Форматирование текста\">\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"bold\" title=\"Жирный (Ctrl+B)\"><b>B</b></button>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"italic\" title=\"Курсив (Ctrl+I)\"><i>I</i></button>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"underline\" title=\"Подчёркнутый (Ctrl+U)\"><u>U</u></button>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"strikeThrough\" title=\"Зачёркнутый\"><s>S</s></button>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"inlineCode\" title=\"Код\">&lt;/&gt;</button>\n                    <span class=\"fmt-sep\"></span>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"heading\" title=\"Заголовок\">H</button>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"insertUnorderedList\" title=\"Список\">\n                      <svg width=\"12\" height=\"12\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"square\" aria-hidden=\"true\">\n                        <line x1=\"8\" y1=\"6\" x2=\"21\" y2=\"6\" /><line x1=\"8\" y1=\"12\" x2=\"21\" y2=\"12\" /><line x1=\"8\" y1=\"18\" x2=\"21\" y2=\"18\" />\n                        <rect x=\"3\" y=\"5\" width=\"2\" height=\"2\" fill=\"currentColor\" /><rect x=\"3\" y=\"11\" width=\"2\" height=\"2\" fill=\"currentColor\" /><rect x=\"3\" y=\"17\" width=\"2\" height=\"2\" fill=\"currentColor\" />\n                      </svg>\n                    </button>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"blockquote\" title=\"Цитата\">”</button>\n                    <span class=\"fmt-sep\"></span>\n                    <button type=\"button\" class=\"fmt-btn\" data-cmd=\"removeFormat\" title=\"Очистить формат\">Tₓ</button>\n                  </div>\n\n                  <div class=\"editor-actions\">\n                    <button type=\"button\" class=\"c-icon-btn\" id=\"pinNoteBtn\" title=\"Закрепить заметку\" aria-label=\"Закрепить заметку\">\n                      <svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"square\" aria-hidden=\"true\">\n                        <path d=\"M12 17v5\" />\n                        <path d=\"M9 10.76 7 15h10l-2-4.24V6h1V3H8v3h1v4.76z\" />\n                      </svg>\n                    </button>\n                    <button type=\"button\" class=\"c-icon-btn is-danger\" id=\"deleteNoteBtn\" title=\"Удалить заметку\" aria-label=\"Удалить заметку\">\n                      <svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"square\" aria-hidden=\"true\">\n                        <polyline points=\"3 6 5 6 21 6\" />\n                        <path d=\"M19 6v14H5V6m3 0V3h8v3\" />\n                      </svg>\n                    </button>\n                  </div>\n                </div>\n\n                <div class=\"editor-scroll\">\n                  <input type=\"text\" id=\"noteTitleInput\" class=\"note-title-input\" placeholder=\"Заголовок\" aria-label=\"Заголовок заметки\" />\n                  <div id=\"noteBodyEditor\" class=\"note-body-editor\" contenteditable=\"true\" data-placeholder=\"Напиши заметку…\" aria-label=\"Текст заметки\"></div>\n                </div>\n\n                <div class=\"editor-status\">\n                  <span id=\"statusUpdated\">СОХРАНЕНО</span>\n                  <span id=\"statusStats\">0 СЛОВ · 0 СИМВ.</span>\n                </div>\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </section><div id=\"contextMenu\" class=\"context-menu\" role=\"menu\">\n    <button type=\"button\" class=\"ctx-btn\" id=\"ctxPinBtn\" role=\"menuitem\">\n      <svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"square\" aria-hidden=\"true\">\n        <path d=\"M12 17v5\" />\n        <path d=\"M9 10.76 7 15h10l-2-4.24V6h1V3H8v3h1v4.76z\" />\n      </svg>\n      <span id=\"ctxPinLabel\">Закрепить заметку</span>\n    </button>\n    <button type=\"button\" class=\"ctx-btn is-danger\" id=\"ctxDeleteBtn\" role=\"menuitem\">\n      <svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"square\" aria-hidden=\"true\">\n        <polyline points=\"3 6 5 6 21 6\" />\n        <path d=\"M19 6v14H5V6m3 0V3h8v3\" />\n      </svg>\n      <span>Удалить заметку</span>\n    </button>\n  </div>\n\n  <!-- Toast -->\n  <div id=\"toast\" class=\"capri-toast\" role=\"status\" aria-live=\"polite\">\n    <span id=\"toastText\">Заметка удалена</span>\n    <button type=\"button\" class=\"toast-undo\" id=\"toastUndoBtn\">Отменить</button>\n  </div>";
export 
    function start(root, initialNotes, persist, expandWidget, attachments) {
      const STORAGE_KEY = 'capri_widget_notes_v1';

      const audio = {
        ctx: null,
        ac() {
          if (!this.ctx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            try { this.ctx = new Ctx(); } catch { return null; }
          }
          if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          return this.ctx;
        },
        beep(f0, f1, dur = 0.06, vol = 0.028) {
          const ctx = this.ac();
          if (!ctx) return;
          const t = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f0, t);
          if (f1) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + dur + 0.02);
        },
        open() { this.beep(500, 840, 0.08, 0.03); },
        close() { this.beep(700, 390, 0.08, 0.028); },
        click() { this.beep(560, 740, 0.045, 0.022); }
      };

      const DEFAULT_NOTES = [];

      let notes = loadNotes();
      let activeId = notes[0] ? notes[0].id : null;
      let isExpanded = false;
      let isMinimized = false;
      let searchQuery = '';
      let contextTargetId = null;
      let lastDeleted = null;
      let toastTimer = null;

      const widget = root.getElementById('capriWidget');
      const widgetCount = root.getElementById('widgetCount');
      const toggleExpandBtn = root.getElementById('toggleExpandBtn');
      const toggleExpandLabel = root.getElementById('toggleExpandLabel');
      const minOrCloseBtn = root.getElementById('minOrCloseBtn');

      const compactList = root.getElementById('compactList');
      const sidebarList = root.getElementById('sidebarList');
      const compactNewBtn = root.getElementById('compactNewBtn');
      const expandedNewBtn = root.getElementById('expandedNewBtn');
      const searchInput = root.getElementById('searchInput');

      const noteTitleInput = root.getElementById('noteTitleInput');
      const noteBodyEditor = root.getElementById('noteBodyEditor');
      const pinNoteBtn = root.getElementById('pinNoteBtn');
      const deleteNoteBtn = root.getElementById('deleteNoteBtn');
      const formatToolbar = root.getElementById('formatToolbar');
      const statusUpdated = root.getElementById('statusUpdated');
      const statusStats = root.getElementById('statusStats');

      const contextMenu = root.getElementById('contextMenu');
      contextMenu.popover='manual';
      let renderedId=null;
      const ctxPinBtn = root.getElementById('ctxPinBtn');
      const ctxPinLabel = root.getElementById('ctxPinLabel');
      const ctxDeleteBtn = root.getElementById('ctxDeleteBtn');

      const toast = root.getElementById('toast');
      const toastText = root.getElementById('toastText');
      const toastUndoBtn = root.getElementById('toastUndoBtn');

      function loadNotes() {return initialNotes;}

      function saveNotes() {persist(notes);}

      function stripHtml(html) {
        const tmp = document.createElement('div');
        tmp.innerHTML = (html || '')
          .replace(/<\/(li|p|div|h2|blockquote)>/gi, '</$1> ')
          .replace(/<br\s*\/?>/gi, ' ');
        return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
      }

      function getDisplayTitle(note) {
        const t = (note.title || '').trim();
        if (t) return t;
        const plain = stripHtml(note.body);
        return plain ? plain.slice(0, 42) : 'Пустая заметка…';
      }

      function getSortedNotes(applySearch = false) {
        const q = applySearch ? searchQuery.trim().toLowerCase() : '';
        const filtered = q
          ? notes.filter(n =>
              (n.title || '').toLowerCase().includes(q) ||
              stripHtml(n.body).toLowerCase().includes(q)
            )
          : notes;

        return [...filtered].sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        });
      }

      function triggerScan() {
        widget.classList.remove('is-scanning');
        void widget.offsetWidth;
        widget.classList.add('is-scanning');
      }

      function setExpanded(expand) {
        if (expand) isMinimized = false;
        expandWidget(expand);
        isExpanded = expand;
        widget.classList.toggle('is-expanded', expand);
        widget.classList.toggle('is-compact', !expand);
        widget.classList.toggle('is-minimized', isMinimized);
        toggleExpandLabel.textContent = expand ? 'СВЕРНУТЬ ←' : 'ОТКРЫТЬ →';
        minOrCloseBtn.title = expand ? 'Закрыть редактор' : (isMinimized ? 'Развернуть' : 'Свернуть');
        closeContextMenu();
        triggerScan();
        if (expand) {
          audio.open();
          renderEditor();
        } else {
          audio.close();
        }
      }

      function toggleMinimized() {
        if (isExpanded) {
          setExpanded(false);
          return;
        }
        isMinimized = !isMinimized;
        expandWidget(false, isMinimized);
        widget.classList.toggle('is-minimized', isMinimized);
        minOrCloseBtn.title = isMinimized ? 'Развернуть' : 'Свернуть';
        audio.click();
      }

      function createNote() {
        const draft=notes.find(n=>!n.pinned && (!String(n.title||'').trim() || ['Пустая заметка…','Пустая заметка...','Новая заметка','Без названия'].includes(n.title)) && !stripHtml(n.body) && !n.attachments?.length);
        if(draft){draft.title='';activeId=draft.id;renderedId=null;searchQuery='';searchInput.value='';saveNotes();renderAll();setExpanded(true);setTimeout(()=>noteTitleInput.focus(),200);return;}
        const newNote = {
          id: 'note-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          title: '',
          body: '',
          pinned: false,
          updatedAt: Date.now()
        };
        notes.unshift(newNote);
        activeId = newNote.id;
        searchQuery = '';
        searchInput.value = '';
        saveNotes();
        renderAll();
        audio.click();
        if (!isExpanded) setExpanded(true);
        else triggerScan();
        setTimeout(() => noteTitleInput.focus(), 200);
      }

      function deleteNote(id) {
        const idx = notes.findIndex(n => n.id === id);
        if (idx === -1) return;
        const [removed] = notes.splice(idx, 1);
        lastDeleted = { note: removed, index: idx };

        if (notes.length === 0) {
          activeId = null;
        } else if (activeId === id) {
          const sorted = getSortedNotes(true);
          activeId = sorted[0] ? sorted[0].id : notes[0].id;
        }

        saveNotes();
        renderAll();
        audio.click();
        showToast('Заметка удалена', true);
      }

      function togglePin(id) {
        const note = notes.find(n => n.id === id);
        if (!note) return;
        note.pinned = !note.pinned;
        saveNotes();
        renderAll();
        audio.click();
        showToast(note.pinned ? 'Заметка закреплена' : 'Заметка откреплена', false);
      }

      function showToast(message, canUndo) {
        toastText.textContent = message;
        toastUndoBtn.style.display = canUndo ? 'inline-block' : 'none';
        toast.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 4000);
      }

      function renderCounts() {
        widgetCount.textContent = notes.length;
      }

      function renderCompactList() {
        const sorted = getSortedNotes(false);
        compactList.replaceChildren();

        sorted.forEach(note => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'note-tile' +
            (note.pinned ? ' is-pinned' : '') +
            (note.id === activeId ? ' is-selected' : '');

          const info = document.createElement('div');
          info.className = 'note-tile__info';

          const kicker = document.createElement('div');
          kicker.className = 'note-tile__kicker';
          kicker.textContent = note.pinned ? 'ЗАКРЕПЛЕНО' : 'ЗАМЕТКА';

          const titleEl = document.createElement('div');
          titleEl.className = 'note-tile__title';
          titleEl.textContent = getDisplayTitle(note);

          const prevEl = document.createElement('div');
          prevEl.className = 'note-tile__preview';
          prevEl.textContent = stripHtml(note.body) || 'Нет текста';

          info.append(kicker, titleEl, prevEl);
          btn.append(info);

          if (note.pinned) {
            const pin = document.createElement('span');
            pin.className = 'pin-icon';
            pin.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M16 3H8a1 1 0 0 0-.7 1.7L9 6.4V11l-2.6 2.6a1 1 0 0 0 .7 1.7H11v5.7a1 1 0 0 0 2 0v-5.7h3.9a1 1 0 0 0 .7-1.7L15 11V6.4l1.7-1.7A1 1 0 0 0 16 3z"/></svg>';
            btn.append(pin);
          }

          btn.addEventListener('click', () => {
            activeId = note.id;
            renderAll();
            setExpanded(true);
          });

          btn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            openContextMenu(e.clientX, e.clientY, note.id);
          });

          compactList.append(btn);
        });
      }

      function renderSidebarList() {
        const sorted = getSortedNotes(true);
        sidebarList.replaceChildren();

        if (sorted.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'sidebar-empty';
          empty.textContent = 'Ничего не найдено';
          sidebarList.append(empty);
          return;
        }

        sorted.forEach(note => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'sidebar-item' + (note.id === activeId ? ' is-active' : '');

          const info = document.createElement('div');
          info.className = 'sidebar-item__info';
          const titleEl = document.createElement('div');
          titleEl.className = 'sidebar-item__title';
          titleEl.textContent = getDisplayTitle(note);
          const subEl = document.createElement('div');
          subEl.className = 'sidebar-item__sub';
          subEl.textContent = stripHtml(note.body) || 'Пусто';
          info.append(titleEl, subEl);
          btn.append(info);

          if (note.pinned) {
            const pin = document.createElement('span');
            pin.className = 'pin-icon';
            pin.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M16 3H8a1 1 0 0 0-.7 1.7L9 6.4V11l-2.6 2.6a1 1 0 0 0 .7 1.7H11v5.7a1 1 0 0 0 2 0v-5.7h3.9a1 1 0 0 0 .7-1.7L15 11V6.4l1.7-1.7A1 1 0 0 0 16 3z"/></svg>';
            btn.append(pin);
          }

          btn.addEventListener('click', () => {
            activeId = note.id;
            audio.click();
            renderAll();
          });

          btn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            openContextMenu(e.clientX, e.clientY, note.id);
          });

          sidebarList.append(btn);
        });
      }

      function renderEditor() {
        const note = notes.find(n => n.id === activeId) || notes[0];
        const well=root.querySelector('.editor-well');
        well.classList.toggle('is-empty',!note);
        if (!note) {renderedId=null;noteTitleInput.value='';noteBodyEditor.replaceChildren();pinNoteBtn.disabled=true;deleteNoteBtn.disabled=true;attachments(null);return;}
        pinNoteBtn.disabled=false;deleteNoteBtn.disabled=false;
        activeId = note.id;

        if (renderedId!==note.id || root.activeElement !== noteTitleInput) noteTitleInput.value = note.title || '';
        if (renderedId!==note.id || root.activeElement !== noteBodyEditor) noteBodyEditor.innerHTML = note.body || '';
        renderedId=note.id;

        pinNoteBtn.classList.toggle('is-pinned', !!note.pinned);
        pinNoteBtn.title = note.pinned ? 'Открепить заметку' : 'Закрепить заметку';
        updateStats(note);
        updateToolbarState();
        attachments(note);
      }

      function updateStats(note) {
        const plain = stripHtml(note.body);
        const chars = plain.length;
        const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
        statusStats.textContent = `${words} СЛОВ · ${chars} СИМВ.`;
        const diff = Math.floor((Date.now() - note.updatedAt) / 1000);
        if (diff < 15) statusUpdated.textContent = 'СОХРАНЕНО ТОЛЬКО ЧТО';
        else if (diff < 60) statusUpdated.textContent = 'ОБНОВЛЕНО < 1 МИН. НАЗАД';
        else statusUpdated.textContent = `ОБНОВЛЕНО ${Math.floor(diff / 60)} МИН. НАЗАД`;
      }

      function renderAll() {
        renderCounts();
        renderCompactList();
        renderSidebarList();
        renderEditor();
      }

      function openContextMenu(x, y, noteId) {
        contextTargetId = noteId;
        const note = notes.find(n => n.id === noteId);
        if (!note) return;
        ctxPinLabel.textContent = note.pinned ? 'Открепить заметку' : 'Закрепить заметку';

        if(!contextMenu.matches(':popover-open'))contextMenu.showPopover();
        const menuW = contextMenu.offsetWidth;
        const menuH = contextMenu.offsetHeight;
        contextMenu.style.left = Math.max(8,Math.min(x, window.innerWidth - menuW - 8)) + 'px';
        contextMenu.style.top = Math.max(8,Math.min(y, window.innerHeight - menuH - 8)) + 'px';
        contextMenu.classList.add('is-open');
      }

      function closeContextMenu() {
        contextMenu.classList.remove('is-open');
        if(contextMenu.matches(':popover-open'))contextMenu.hidePopover();
      }

      function applyFormat(cmd) {
        noteBodyEditor.focus();
        if (cmd === 'heading') {
          const block = document.queryCommandValue('formatBlock').toLowerCase();
          document.execCommand('formatBlock', false, block === 'h2' ? 'p' : 'h2');
        } else if (cmd === 'blockquote') {
          const block = document.queryCommandValue('formatBlock').toLowerCase();
          document.execCommand('formatBlock', false, block === 'blockquote' ? 'p' : 'blockquote');
        } else if (cmd === 'inlineCode') {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            const text = sel.toString();
            const safe = (text || 'код').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            document.execCommand('insertHTML', false, `<code>${safe}</code>`);
          }
        } else if (cmd === 'removeFormat') {
          document.execCommand('removeFormat', false, null);
          document.execCommand('formatBlock', false, 'p');
        } else {
          document.execCommand(cmd, false, null);
        }
        audio.click();
        syncActiveNoteBody();
        updateToolbarState();
      }

      function updateToolbarState() {
        formatToolbar.querySelectorAll('.fmt-btn').forEach(btn => {
          const cmd = btn.dataset.cmd;
          let active = false;
          try {
            if (cmd === 'heading') active = document.queryCommandValue('formatBlock').toLowerCase() === 'h2';
            else if (cmd === 'blockquote') active = document.queryCommandValue('formatBlock').toLowerCase() === 'blockquote';
            else if (['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList'].includes(cmd)) {
              active = document.queryCommandState(cmd);
            }
          } catch {}
          btn.classList.toggle('is-active', active);
        });
      }

      function syncActiveNoteBody() {
        const note = notes.find(n => n.id === activeId);
        if (!note) return;
        note.body = noteBodyEditor.innerHTML;
        note.updatedAt = Date.now();
        saveNotes();
        renderCompactList();
        renderSidebarList();
        updateStats(note);
      }

      toggleExpandBtn.addEventListener('click', () => setExpanded(!isExpanded));
      minOrCloseBtn.addEventListener('click', toggleMinimized);
      compactNewBtn.addEventListener('click', createNote);
      expandedNewBtn.addEventListener('click', createNote);

      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        renderSidebarList();
      });

      noteTitleInput.addEventListener('input', () => {
        const note = notes.find(n => n.id === activeId);
        if (!note) return;
        note.title = noteTitleInput.value;
        note.updatedAt = Date.now();
        saveNotes();
        renderCompactList();
        renderSidebarList();
        updateStats(note);
      });

      noteBodyEditor.addEventListener('input', syncActiveNoteBody);
      noteBodyEditor.addEventListener('keyup', updateToolbarState);
      noteBodyEditor.addEventListener('mouseup', updateToolbarState);

      formatToolbar.addEventListener('click', (e) => {
        const btn = e.target.closest('.fmt-btn');
        if (btn) applyFormat(btn.dataset.cmd);
      });

      pinNoteBtn.addEventListener('click', () => { if (activeId) togglePin(activeId); });
      deleteNoteBtn.addEventListener('click', () => { if (activeId) deleteNote(activeId); });

      ctxPinBtn.addEventListener('click', () => {
        if (contextTargetId) togglePin(contextTargetId);
        closeContextMenu();
      });

      ctxDeleteBtn.addEventListener('click', () => {
        if (contextTargetId) deleteNote(contextTargetId);
        closeContextMenu();
      });

      toastUndoBtn.addEventListener('click', () => {
        if (!lastDeleted) return;
        notes.splice(Math.min(lastDeleted.index, notes.length), 0, lastDeleted.note);
        activeId = lastDeleted.note.id;
        lastDeleted = null;
        toast.classList.remove('is-visible');
        saveNotes();
        renderAll();
        audio.click();
      });

      root.addEventListener('click', (e) => {
        if (!contextMenu.contains(e.target)) closeContextMenu();
      });
      document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(contextMenu))closeContextMenu();});
      document.addEventListener('scroll',e=>{if(!e.composedPath().includes(contextMenu))closeContextMenu();},true);
      window.addEventListener('resize',closeContextMenu);

      root.addEventListener('keydown', (e) => {
        if(e.key==='F11')return;
        e.stopPropagation();
        if (e.key === 'Escape') {
          if (contextMenu.classList.contains('is-open')) closeContextMenu();
          else if (isExpanded) setExpanded(false);
        }
      });

      renderAll();
      return {
        replace(next) {
          const current=notes.find(n=>n.id===activeId),incoming=next.find(n=>n.id===activeId);
          if(current?.title!==incoming?.title||current?.body!==incoming?.body)renderedId=null;
          notes=next;
          renderAll();
        }
      };
    }
