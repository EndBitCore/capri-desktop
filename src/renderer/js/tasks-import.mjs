export const markup="<section id=\"tasksWidget\" class=\"capri-widget is-compact\" aria-label=\"Виджет Мои задачи CAPRI\">\n      <div class=\"widget-scan\" aria-hidden=\"true\"></div>\n\n      <header class=\"widget-head\">\n        <div class=\"widget-head-left\">\n          <span class=\"drag-dots\" aria-hidden=\"true\">\n            <i></i><i></i><i></i><i></i><i></i><i></i>\n          </span>\n          <span class=\"widget-tag\">МОИ ЗАДАЧИ</span>\n          <span class=\"widget-count\">\n            <span id=\"tasksCounter\">0/0</span>\n            <span class=\"widget-pct\" id=\"tasksPct\">0%</span>\n          </span>\n        </div>\n\n        <div class=\"widget-head-right\">\n          <button type=\"button\" class=\"head-add-pill\" id=\"quickAddToggleBtn\">+ ЗАДАЧА</button>\n          <button type=\"button\" class=\"head-action-btn\" id=\"toggleExpandBtn\">\n            <span id=\"toggleExpandLabel\">ОТКРЫТЬ →</span>\n          </button>\n          <button type=\"button\" class=\"head-min-btn\" id=\"minOrCloseBtn\" title=\"Свернуть\" aria-label=\"Свернуть\">−</button>\n        </div>\n      </header>\n\n      <div class=\"progress-track\" aria-hidden=\"true\">\n        <div class=\"progress-fill\" id=\"progressFill\"></div>\n      </div>\n\n      <div class=\"widget-body\">\n        <!-- КОМПАКТНЫЙ ВИДЖЕТ -->\n        <div class=\"view-compact\" id=\"compactView\">\n          <div class=\"compact-inner\">\n            <div class=\"quick-add-wrap\" id=\"quickAddWrap\">\n              <form class=\"quick-add-row\" id=\"quickAddForm\" autocomplete=\"off\">\n                <input type=\"text\" class=\"quick-add-input\" id=\"quickAddInput\" placeholder=\"Новая задача… (Enter)\" />\n                <button type=\"submit\" class=\"c-btn is-green\">OK</button>\n              </form>\n            </div>\n\n            <div class=\"tasks-well\" id=\"compactTasksList\"></div>\n\n            <div class=\"compact-foot\">\n              <span class=\"mood-wrap\">\n                <span class=\"mood-dot\" id=\"moodDot\" aria-hidden=\"true\"></span>\n                <span class=\"mood-line\" id=\"moodLine\">Начнём с самого простого?</span>\n              </span>\n              <button type=\"button\" class=\"c-btn\" id=\"clearDoneCompactBtn\" hidden>Убрать готовые</button>\n            </div>\n          </div>\n        </div>\n\n        <!-- РАСКРЫТЫЙ РЕЖИМ -->\n        <div class=\"view-expanded\" id=\"expandedView\">\n          <div class=\"expanded-inner\">\n            <div class=\"expanded-toolbar\">\n              <div class=\"filter-tabs\" id=\"filterTabs\" role=\"tablist\">\n                <button type=\"button\" class=\"filter-tab is-active\" data-filter=\"all\">Все</button>\n                <button type=\"button\" class=\"filter-tab\" data-filter=\"active\">Активные</button>\n                <button type=\"button\" class=\"filter-tab\" data-filter=\"done\">Готовые</button>\n              </div>\n\n              <div class=\"expanded-toolbar-actions\">\n                <button type=\"button\" class=\"c-btn\" id=\"clearDoneExpandedBtn\">Очистить готовые</button>\n                <button type=\"button\" class=\"c-btn is-green\" id=\"expandedNewTaskBtn\">+ Новая задача</button>\n              </div>\n            </div>\n\n            <div class=\"expanded-grid\">\n              <div class=\"tasks-well\" id=\"expandedTasksList\"></div>\n\n              <div class=\"detail-well\" id=\"detailWell\">\n                <span class=\"detail-kicker\">ДЕТАЛИ ЗАДАЧИ</span>\n\n                <div>\n                  <label class=\"detail-label\" for=\"detailTitleInput\">Задача</label>\n                  <input type=\"text\" id=\"detailTitleInput\" class=\"detail-input\" placeholder=\"Название задачи…\" />\n                </div>\n\n                <div>\n                  <span class=\"detail-label\">Тег</span>\n                  <div class=\"tag-row\" id=\"detailTagRow\"></div>\n                  <div class=\"custom-tag-wrap\" id=\"customTagWrap\">\n                    <form class=\"custom-tag-form\" id=\"customTagForm\" autocomplete=\"off\">\n                      <input type=\"text\" class=\"custom-tag-input\" id=\"customTagInput\" maxlength=\"24\" placeholder=\"Своя фраза для тега…\" />\n                      <button type=\"submit\" class=\"c-btn is-green\">OK</button>\n                    </form>\n                  </div>\n                </div>\n\n                <div class=\"detail-note-field\">\n                  <label class=\"detail-label\" for=\"detailNoteInput\">Комментарий</label>\n                  <textarea id=\"detailNoteInput\" class=\"detail-textarea\" placeholder=\"Добавь заметку к задаче…\"></textarea>\n                </div>\n\n                <div class=\"detail-actions\">\n                  <button type=\"button\" class=\"c-btn\" id=\"detailPriorityBtn\">В приоритет</button>\n                  <button type=\"button\" class=\"c-btn is-pink\" id=\"detailDeleteBtn\">Удалить</button>\n                </div>\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </section><div id=\"contextMenu\" class=\"context-menu\" role=\"menu\">\n    <button type=\"button\" class=\"ctx-btn\" id=\"ctxPriorityBtn\" role=\"menuitem\">\n      <span id=\"ctxPriorityLabel\">В приоритет</span>\n    </button>\n    <button type=\"button\" class=\"ctx-btn\" id=\"ctxToggleDoneBtn\" role=\"menuitem\">\n      <span id=\"ctxDoneLabel\">Отметить готовой</span>\n    </button>\n    <button type=\"button\" class=\"ctx-btn is-danger\" id=\"ctxDeleteBtn\" role=\"menuitem\">\n      <span>Удалить задачу</span>\n    </button>\n  </div>\n\n  <!-- Toast -->\n  <div id=\"toast\" class=\"capri-toast\" role=\"status\" aria-live=\"polite\">\n    <span id=\"toastText\">Задача удалена</span>\n    <button type=\"button\" class=\"toast-undo\" id=\"toastUndoBtn\">Отменить</button>\n  </div>";
export 
    function start(root, initialTasks, persist, expandWidget) {
      const STORAGE_KEY = 'capri_widget_tasks_v2';
      const TAGS_STORAGE_KEY = 'capri_tasks_custom_tags_v1';
      const PRESET_TAGS = ['КОД', 'СРОЧНО', 'ИДЕЯ'];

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
        done() {
          this.beep(523.25, 783.99, 0.09, 0.03);
          setTimeout(() => this.beep(987.77, 1046.5, 0.08, 0.022), 45);
        },
        open() { this.beep(500, 840, 0.08, 0.03); },
        close() { this.beep(700, 390, 0.08, 0.028); },
        click() { this.beep(560, 740, 0.045, 0.022); }
      };



      let tasks = loadTasks();
      let customTags = loadCustomTags();
      let activeId = tasks[0] ? tasks[0].id : null;
      let isExpanded = false;
      let isMinimized = false;
      let isQuickAddOpen = false;
      let isCustomTagOpen = false;
      let currentFilter = 'all';
      let contextTargetId = null;
      let lastDeleted = null;
      let toastTimer = null;

      const widget = root.getElementById('tasksWidget');
      const tasksCounter = root.getElementById('tasksCounter');
      const tasksPct = root.getElementById('tasksPct');
      const progressFill = root.getElementById('progressFill');
      const quickAddToggleBtn = root.getElementById('quickAddToggleBtn');
      const toggleExpandBtn = root.getElementById('toggleExpandBtn');
      const toggleExpandLabel = root.getElementById('toggleExpandLabel');
      const minOrCloseBtn = root.getElementById('minOrCloseBtn');

      const quickAddWrap = root.getElementById('quickAddWrap');
      const quickAddForm = root.getElementById('quickAddForm');
      const quickAddInput = root.getElementById('quickAddInput');
      const compactTasksList = root.getElementById('compactTasksList');
      const moodDot = root.getElementById('moodDot');
      const moodLine = root.getElementById('moodLine');
      const clearDoneCompactBtn = root.getElementById('clearDoneCompactBtn');

      const filterTabs = root.getElementById('filterTabs');
      const clearDoneExpandedBtn = root.getElementById('clearDoneExpandedBtn');
      const expandedNewTaskBtn = root.getElementById('expandedNewTaskBtn');
      const expandedTasksList = root.getElementById('expandedTasksList');

      const detailTitleInput = root.getElementById('detailTitleInput');
      const detailTagRow = root.getElementById('detailTagRow');
      const customTagWrap = root.getElementById('customTagWrap');
      const customTagForm = root.getElementById('customTagForm');
      const customTagInput = root.getElementById('customTagInput');
      const detailNoteInput = root.getElementById('detailNoteInput');
      const detailPriorityBtn = root.getElementById('detailPriorityBtn');
      const detailDeleteBtn = root.getElementById('detailDeleteBtn');

      const contextMenu = root.getElementById('contextMenu');
      contextMenu.popover='manual';
      let renderedId=null;
      const deleting=new Set(),seenRows=new Set();
      const ctxPriorityBtn = root.getElementById('ctxPriorityBtn');
      const ctxPriorityLabel = root.getElementById('ctxPriorityLabel');
      const ctxToggleDoneBtn = root.getElementById('ctxToggleDoneBtn');
      const ctxDoneLabel = root.getElementById('ctxDoneLabel');
      const ctxDeleteBtn = root.getElementById('ctxDeleteBtn');
      const deleteTagButton=document.createElement('button');
      deleteTagButton.type='button';
      deleteTagButton.className='ctx-btn is-danger';
      deleteTagButton.textContent='Удалить тег';
      deleteTagButton.hidden=true;
      contextMenu.append(deleteTagButton);
      let tagToDelete='';

      const toast = root.getElementById('toast');
      const toastText = root.getElementById('toastText');
      const toastUndoBtn = root.getElementById('toastUndoBtn');

      function loadTasks() {return initialTasks;}

      function saveTasks() {persist(tasks);}

      function loadCustomTags() {
        try {
          const raw = localStorage.getItem(TAGS_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
          }
        } catch {}
        return [];
      }

      function saveCustomTags() {
        try { localStorage.setItem(TAGS_STORAGE_KEY, JSON.stringify(customTags)); } catch {}
      }

      function renderTagChips(activeTag, disabled) {
        detailTagRow.replaceChildren();
        const allTags = ['', ...PRESET_TAGS, ...customTags];
        if (activeTag && !allTags.includes(activeTag)) {
          allTags.push(activeTag);
        }
        allTags.forEach(tagVal => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tag-chip' + (!disabled && (activeTag || '') === tagVal ? ' is-active' : '');
          btn.dataset.tag = tagVal;
          btn.textContent = tagVal === '' ? 'Без тега' : tagVal;
          btn.disabled = !!disabled;
          detailTagRow.append(btn);
        });
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'tag-chip is-add';
        addBtn.dataset.action = 'add-tag';
        addBtn.textContent = '+ Добавить тег';
        addBtn.disabled = !!disabled;
        detailTagRow.append(addBtn);
      }

      function getSortedTasks(filter = 'all') {
        const filtered = tasks.filter(t => {
          if (filter === 'active') return !t.done;
          if (filter === 'done') return t.done;
          return true;
        });
        return [...filtered].sort((a, b) => {
          if (a.done !== b.done) return a.done ? 1 : -1;
          if (!a.done && a.priority !== b.priority) return a.priority ? -1 : 1;
          return b.createdAt - a.createdAt;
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
        updateMinimizeButton();
        closeContextMenu();
        triggerScan();
        if (expand) {
          audio.open();
          renderAll();
        } else {
          audio.close();
        }
      }

      function updateMinimizeButton() {
        minOrCloseBtn.textContent = isMinimized ? '+' : '−';
        minOrCloseBtn.title = isMinimized ? 'Развернуть' : 'Свернуть';
        minOrCloseBtn.setAttribute('aria-label', minOrCloseBtn.title);
        minOrCloseBtn.setAttribute('aria-expanded', String(!isMinimized));
      }

      function toggleMinimized() {
        if (isExpanded) {
          setExpanded(false);
          return;
        }
        isMinimized = !isMinimized;
        expandWidget(false,isMinimized);
        widget.classList.toggle('is-minimized', isMinimized);
        updateMinimizeButton();
        audio.click();
      }

      function openQuickAdd() {
        if (isMinimized) {
          isMinimized = false;
          widget.classList.remove('is-minimized');
          updateMinimizeButton();
          expandWidget(false,false);
        }
        if (isExpanded) {
          addTask('Новая задача');
          setTimeout(() => {
            detailTitleInput.focus();
            detailTitleInput.select();
          }, 80);
          return;
        }
        isQuickAddOpen = !isQuickAddOpen;
        quickAddWrap.classList.toggle('is-open', isQuickAddOpen);
        audio.click();
        if (isQuickAddOpen) {
          setTimeout(() => quickAddInput.focus(), 140);
        }
      }

      function addTask(title) {
        const clean = (title || '').trim();
        if (!clean) return;
        if(clean==='Новая задача'){const draft=tasks.find(t=>t.title==='Новая задача'&&!t.note&&!t.tag&&!t.done&&!t.priority);if(draft){activeId=draft.id;renderedId=null;renderAll();return;}}
        const item = {
          id: 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          title: clean,
          note: '',
          tag: '',
          done: false,
          priority: false,
          createdAt: Date.now()
        };
        tasks.unshift(item);
        activeId = item.id;
        saveTasks();
        renderAll();
        triggerScan();
      }

      function toggleTaskDone(id) {
        const task = tasks.find(t => t.id === id);
        if (!task) return;
        task.done = !task.done;
        saveTasks();
        if (task.done) audio.done();
        else audio.click();
        renderAll();
      }

      function togglePriority(id) {
        const task = tasks.find(t => t.id === id);
        if (!task) return;
        task.priority = !task.priority;
        saveTasks();
        audio.click();
        renderAll();
      }

      function deleteTask(id, rowEl) {
        const idx = tasks.findIndex(t => t.id === id);
        if (idx === -1 || deleting.has(id)) return;
        deleting.add(id);

        const commitDelete = () => {
          const currentIndex=tasks.findIndex(t=>t.id===id);deleting.delete(id);if(currentIndex<0)return;
          const [removed] = tasks.splice(currentIndex, 1);
          lastDeleted = { task: removed, index: idx };
          if (activeId === id) {
            const sorted = getSortedTasks(currentFilter);
            activeId = sorted[0] ? sorted[0].id : (tasks[0] ? tasks[0].id : null);
          }
          saveTasks();
          renderAll();
          audio.click();
          showToast('Задача удалена', true);
        };

        if (rowEl) {
          rowEl.classList.add('is-removing');
          setTimeout(commitDelete, 190);
        } else {
          commitDelete();
        }
      }

      function clearDoneTasks() {
        const count = tasks.filter(t => t.done).length;
        if (!count) return;
        tasks = tasks.filter(t => !t.done);
        if (!tasks.some(t => t.id === activeId)) {
          activeId = tasks[0] ? tasks[0].id : null;
        }
        saveTasks();
        audio.click();
        renderAll();
        showToast(`Удалено готовых: ${count}`, false);
      }

      function showToast(msg, canUndo) {
        toastText.textContent = msg;
        toastUndoBtn.style.display = canUndo ? 'inline-block' : 'none';
        toast.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 4000);
      }

      function renderProgressAndMood() {
        const total = tasks.length;
        const done = tasks.filter(t => t.done).length;
        const pct = total ? Math.round((done / total) * 100) : 0;

        tasksCounter.textContent = `${done}/${total}`;
        tasksPct.textContent = `${pct}%`;
        progressFill.style.width = `${pct}%`;
        clearDoneCompactBtn.hidden = done === 0;
        clearDoneExpandedBtn.disabled = done === 0;

        moodDot.classList.toggle('is-mid', done > 0 && done < total);
        moodDot.classList.toggle('is-all', total > 0 && done === total);

        if (total === 0) {
          moodLine.innerHTML = 'Список пуст — добавь первую задачу.';
        } else if (done === 0) {
          moodLine.innerHTML = 'Начнём с самого простого?';
        } else if (done < total) {
          moodLine.innerHTML = 'Шаг за шагом. <strong>Я болею за тебя.</strong>';
        } else {
          moodLine.innerHTML = '<strong>Всё готово!</strong> Отличный темп.';
        }
      }

      function buildTaskRow(task, inExpanded) {
        const row = document.createElement('div');
        row.dataset.taskId=task.id;
        const rowKey=String(inExpanded)+task.id;if(seenRows.has(rowKey))row.style.animation='none';else seenRows.add(rowKey);
        row.className = 'task-row' +
          (task.done ? ' is-done' : '') +
          (task.priority ? ' is-priority' : '');

        if (inExpanded && task.id === activeId) {
          row.style.background = 'var(--c-slab-hi)';

        }

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'task-check';
        checkBtn.setAttribute('aria-label', task.done ? 'Снять отметку' : 'Отметить выполненной');
        checkBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="square"><polyline points="20 6 9 17 4 12"/></svg>';
        checkBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleTaskDone(task.id);
        });

        const textBtn = document.createElement('button');
        textBtn.type = 'button';
        textBtn.className = 'task-text-btn';

        const titleEl = document.createElement('span');
        titleEl.className = 'task-title';
        titleEl.textContent = task.title;
        textBtn.append(titleEl);

        if ((task.priority && !task.done) || task.tag) {
          const badges = document.createElement('div');
          badges.className = 'task-badges';
          if (task.priority && !task.done) {
            const p = document.createElement('span');
            p.className = 'task-badge is-prio';
            p.textContent = 'ПРИОРИТЕТ';
            badges.append(p);
          }
          if (task.tag) {
            const tg = document.createElement('span');
            tg.className = 'task-badge is-tag';
            tg.textContent = task.tag;
            badges.append(tg);
          }
          textBtn.append(badges);
        }

        textBtn.addEventListener('click', () => {
          activeId = task.id;
          if (!isExpanded) setExpanded(true);
          else renderAll();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'task-del-btn';
        delBtn.title = 'Удалить задачу';
        delBtn.setAttribute('aria-label', 'Удалить задачу');
        delBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14H5V6m3 0V3h8v3"/></svg>';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteTask(task.id, row);
        });

        row.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          openContextMenu(e.clientX, e.clientY, task.id);
        });

        row.append(checkBtn, textBtn, delBtn);
        return row;
      }

      function renderCompactList() {
        const sorted = getSortedTasks('all');
        compactTasksList.replaceChildren();
        if (sorted.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'empty-state';
          empty.textContent = 'Задач пока нет. Нажмите + ЗАДАЧА.';
          compactTasksList.append(empty);
          return;
        }
        sorted.forEach(t => compactTasksList.append(buildTaskRow(t, false)));
      }

      function renderExpandedList() {
        const sorted = getSortedTasks(currentFilter);
        expandedTasksList.replaceChildren();
        if (sorted.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'empty-state';
          empty.textContent = 'В этой категории задач нет';
          expandedTasksList.append(empty);
          return;
        }
        sorted.forEach(t => expandedTasksList.append(buildTaskRow(t, true)));
      }

      function renderDetail() {
        const task = tasks.find(t => t.id === activeId) || getSortedTasks(currentFilter)[0] || null;
        if (!task) {
          renderedId=null;
          detailTitleInput.value = '';
          detailNoteInput.value = '';
          detailTitleInput.disabled = true;
          detailNoteInput.disabled = true;
          detailPriorityBtn.disabled = true;
          detailDeleteBtn.disabled = true;
          isCustomTagOpen = false;
          customTagWrap.classList.remove('is-open');
          renderTagChips('', true);
          return;
        }
        activeId = task.id;
        detailTitleInput.disabled = false;
        detailNoteInput.disabled = false;
        detailPriorityBtn.disabled = false;
        detailDeleteBtn.disabled = false;

        if (renderedId!==task.id || root.activeElement !== detailTitleInput) detailTitleInput.value = task.title;
        if (renderedId!==task.id || root.activeElement !== detailNoteInput) detailNoteInput.value = task.note || '';

        renderedId=task.id;
        renderTagChips(task.tag || '', false);

        detailPriorityBtn.textContent = task.priority ? 'Снять приоритет' : 'В приоритет';
        detailPriorityBtn.classList.toggle('is-pink', !!task.priority);
      }

      function renderAll() {
        const visible=getSortedTasks(currentFilter);
        if(!visible.some(t=>t.id===activeId))activeId=visible[0]?.id||null;
        renderProgressAndMood();
        renderCompactList();
        renderExpandedList();
        renderDetail();
      }

      function openContextMenu(x, y, taskId) {
        contextTargetId = taskId;
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        ctxPriorityLabel.textContent = task.priority ? 'Снять приоритет' : 'В приоритет';
        ctxDoneLabel.textContent = task.done ? 'Вернуть в активные' : 'Отметить готовой';

        if(!contextMenu.matches(':popover-open'))contextMenu.showPopover();
        contextMenu.style.left=Math.max(8,Math.min(x,innerWidth-contextMenu.offsetWidth-8))+'px';
        contextMenu.style.top=Math.max(8,Math.min(y,innerHeight-contextMenu.offsetHeight-8))+'px';
        contextMenu.classList.add('is-open');
      }

      function closeContextMenu() {
        contextMenu.classList.remove('is-open');
        if(contextMenu.matches(':popover-open'))contextMenu.hidePopover();
        deleteTagButton.hidden=true;
        for(const button of [ctxPriorityBtn,ctxToggleDoneBtn,ctxDeleteBtn])button.hidden=false;
        tagToDelete='';
      }

      quickAddToggleBtn.addEventListener('click', openQuickAdd);
      toggleExpandBtn.addEventListener('click', () => setExpanded(!isExpanded));
      minOrCloseBtn.addEventListener('click', toggleMinimized);

      quickAddForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = quickAddInput.value.trim();
        if (!val) return;
        addTask(val);
        quickAddInput.value = '';
        isQuickAddOpen = false;
        quickAddWrap.classList.remove('is-open');
        audio.click();
      });

      quickAddInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          isQuickAddOpen = false;
          quickAddWrap.classList.remove('is-open');
        }
      });

      clearDoneCompactBtn.addEventListener('click', clearDoneTasks);
      clearDoneExpandedBtn.addEventListener('click', clearDoneTasks);

      expandedNewTaskBtn.addEventListener('click', () => {
        addTask('Новая задача');
        setTimeout(() => {
          detailTitleInput.focus();
          detailTitleInput.select();
        }, 60);
      });

      filterTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-tab');
        if (!btn) return;
        currentFilter = btn.dataset.filter;
        const visible=getSortedTasks(currentFilter);if(!visible.some(t=>t.id===activeId))activeId=visible[0]?.id||null;
        renderedId=null;renderDetail();
        filterTabs.querySelectorAll('.filter-tab').forEach(b => b.classList.toggle('is-active', b === btn));
        audio.click();
        renderExpandedList();
      });

      detailTagRow.addEventListener('click', (e) => {
        const chip = e.target.closest('.tag-chip');
        if (!chip || !activeId) return;
        if (chip.dataset.action === 'add-tag') {
          isCustomTagOpen = !isCustomTagOpen;
          customTagWrap.classList.toggle('is-open', isCustomTagOpen);
          audio.click();
          if (isCustomTagOpen) setTimeout(() => customTagInput.focus(), 80);
          return;
        }
        const task = tasks.find(t => t.id === activeId);
        if (!task) return;
        task.tag = chip.dataset.tag;
        saveTasks();
        audio.click();
        renderAll();
      });

      detailTagRow.addEventListener('contextmenu',event=>{
        const tag=event.target.closest('.tag-chip')?.dataset.tag;
        if(!tag||PRESET_TAGS.includes(tag))return;
        event.preventDefault();
        event.stopPropagation();
        closeContextMenu();
        tagToDelete=tag;
        for(const button of [ctxPriorityBtn,ctxToggleDoneBtn,ctxDeleteBtn])button.hidden=true;
        deleteTagButton.hidden=false;
        contextMenu.showPopover();
        contextMenu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-contextMenu.offsetWidth-8))+'px';
        contextMenu.style.top=Math.max(8,Math.min(event.clientY,innerHeight-contextMenu.offsetHeight-8))+'px';
        contextMenu.classList.add('is-open');
      });
      deleteTagButton.addEventListener('click',()=>{
        const tag=tagToDelete;
        closeContextMenu();
        if(!tag)return;
        customTags=loadCustomTags().filter(value=>value!==tag);
        saveCustomTags();
        for(const task of tasks)if(task.tag===tag)task.tag='';
        saveTasks();
        audio.click();
        renderAll();
      });

      customTagForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const phrase = customTagInput.value.trim();
        if (!phrase || !activeId) return;
        const task = tasks.find(t => t.id === activeId);
        if (!task) return;
        customTags=loadCustomTags();
        if (!PRESET_TAGS.includes(phrase) && !customTags.includes(phrase)) {
          customTags.push(phrase);
          saveCustomTags();
        }
        task.tag = phrase;
        saveTasks();
        customTagInput.value = '';
        isCustomTagOpen = false;
        customTagWrap.classList.remove('is-open');
        audio.click();
        renderAll();
      });

      customTagInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          isCustomTagOpen = false;
          customTagWrap.classList.remove('is-open');
        }
      });

      detailTitleInput.addEventListener('input', () => {
        const task = tasks.find(t => t.id === activeId);
        if (!task) return;
        task.title = detailTitleInput.value || 'Без названия';
        saveTasks();
        renderCompactList();
        renderExpandedList();
      });

      detailNoteInput.addEventListener('input', () => {
        const task = tasks.find(t => t.id === activeId);
        if (!task) return;
        task.note = detailNoteInput.value;
        saveTasks();
      });

      detailPriorityBtn.addEventListener('click', () => {
        if (activeId) togglePriority(activeId);
      });

      detailDeleteBtn.addEventListener('click', () => {
        if (activeId) deleteTask(activeId);
      });

      ctxPriorityBtn.addEventListener('click', () => {
        if (contextTargetId) togglePriority(contextTargetId);
        closeContextMenu();
      });

      ctxToggleDoneBtn.addEventListener('click', () => {
        if (contextTargetId) toggleTaskDone(contextTargetId);
        closeContextMenu();
      });

      ctxDeleteBtn.addEventListener('click', () => {
        if (contextTargetId) deleteTask(contextTargetId);
        closeContextMenu();
      });

      toastUndoBtn.addEventListener('click', () => {
        if (!lastDeleted) return;
        tasks.splice(Math.min(lastDeleted.index, tasks.length), 0, lastDeleted.task);
        activeId = lastDeleted.task.id;
        lastDeleted = null;
        toast.classList.remove('is-visible');
        saveTasks();
        renderAll();
        audio.click();
      });

      root.addEventListener('click', (e) => {
        if (!contextMenu.contains(e.target)) closeContextMenu();
      });

      root.addEventListener('keydown', (e) => {
        if(e.key==='F11')return;
        e.stopPropagation();
        if (e.key === 'Escape') {
          if (contextMenu.classList.contains('is-open')) closeContextMenu();
          else if (isExpanded) setExpanded(false);
        }
      });

      document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(contextMenu))closeContextMenu();});
      document.addEventListener('scroll',e=>{if(!e.composedPath().includes(contextMenu))closeContextMenu();},true);
      window.addEventListener('resize',closeContextMenu);
      renderAll();
    }
