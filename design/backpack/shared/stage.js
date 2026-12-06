/* ==========================================================================
   CAPRI // BACKPACK — Minimal Preview Chrome, Icons & Helpers
   ========================================================================== */
(function () {
  'use strict';

  const VARIANTS = [
    { id: 'v1', label: '1 · Сплит-инспектор', href: '../variant-1-inspector/index.html' },
    { id: 'v2', label: '2 · Картриджи', href: '../variant-2-cartridge/index.html' },
    { id: 'v3', label: '3 · Сетка + шторка', href: '../variant-3-adaptive-grid/index.html' },
    { id: 'v4', label: '4 · Структурком', href: '../variant-4-structured/index.html' }
  ];

  const icons = {
    search: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="M15.2 15.2 20 20"/></svg>',
    plus: () => '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    close: () => '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg>',
    chevLeft: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" aria-hidden="true"><path d="M15 6 9 12l6 6"/></svg>',
    chevRight: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    clipboard: () => '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><rect x="6" y="4" width="12" height="16"/><path d="M9 4V2h6v2"/></svg>',
    pin: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M15 3l6 6-4 4v5l-3-3-5 5-1-1 5-5-3-3h5z"/></svg>',
    copy: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><rect x="9" y="9" width="11" height="11"/><path d="M5 15H4V4h11v1"/></svg>',
    trash: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M4 6h16M9 6V4h6v2M7 6l1 14h8l1-14"/></svg>',
    send: () => '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    grid: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>',
    list: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    file: () => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5"/></svg>',
    link: () => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/></svg>',
    text: () => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M4 6h16M4 11h12M4 16h14"/></svg>',
    media: () => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="3" y="4" width="18" height="16"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-6 6-3-3-4 4"/></svg>',
    eye: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    folder: () => '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M3 5h7l2 2.5h9v11.5H3z"/></svg>',
    folderMove: () => '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M3 5h6.5l2 2.5H21v11H3z"/><path d="M10 13h6M13.5 10.5 16 13l-2.5 2.5"/></svg>',
    edit: () => '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" aria-hidden="true"><path d="M15 4l5 5L8 21H3v-5z"/></svg>',
    check: () => '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" aria-hidden="true"><path d="M4 12.5 9.5 18 20 6"/></svg>'
  };

  function kindIcon(kind) {
    return (icons[kind] || icons.file)();
  }

  function initStage(options) {
    const activeId = options?.activeId || 'v1';
    const shell = document.querySelector('.bp-shell');
    const workspace = document.querySelector('.bp-stage__workspace');

    // Минимальная полоса переключения: только 4 варианта
    const bar = document.createElement('header');
    bar.className = 'bp-demo-bar';
    const navHtml = VARIANTS.map((v) =>
      `<a class="bp-demo-link${v.id === activeId ? ' is-active' : ''}" href="${v.href}">${v.label}</a>`
    ).join('');
    bar.innerHTML = `<nav class="bp-demo-bar__nav" aria-label="Варианты рюкзака">${navHtml}</nav>`;
    document.body.prepend(bar);

    let reopenBtn = null;
    if (workspace) {
      reopenBtn = document.createElement('button');
      reopenBtn.type = 'button';
      reopenBtn.className = 'bp-reopen-btn';
      reopenBtn.textContent = 'Открыть рюкзак';
      reopenBtn.hidden = true;
      reopenBtn.addEventListener('click', openShell);
      workspace.appendChild(reopenBtn);
    }

    function openShell() {
      shell?.classList.remove('is-closed');
      if (reopenBtn) reopenBtn.hidden = true;
    }

    function closeShell() {
      shell?.classList.add('is-closed');
      if (reopenBtn) reopenBtn.hidden = false;
    }

    function sendToChat() {
      // В чистом предпросмотре без чата статус показывает сам рюкзак через showToast
    }

    return { openShell, closeShell, sendToChat };
  }

  function attachDropZone(shellEl, store, onAdded) {
    if (!shellEl || !store) return;
    let veil = shellEl.querySelector('.bp-dropveil');
    if (!veil) {
      veil = document.createElement('div');
      veil.className = 'bp-dropveil';
      veil.hidden = true;
      veil.textContent = '+ Закинуть файл в чип';
      shellEl.appendChild(veil);
    }
    let depth = 0;
    shellEl.addEventListener('dragenter', (event) => {
      if (!event.dataTransfer?.types?.includes('Files')) return;
      event.preventDefault();
      depth += 1;
      veil.hidden = false;
    });
    shellEl.addEventListener('dragover', (event) => {
      if (!event.dataTransfer?.types?.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });
    shellEl.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) veil.hidden = true;
    });
    shellEl.addEventListener('drop', (event) => {
      if (!event.dataTransfer?.files?.length) return;
      event.preventDefault();
      depth = 0;
      veil.hidden = true;
      const added = store.addFiles(event.dataTransfer.files);
      onAdded?.(added);
    });
  }

  function bindStepper(rootEl, options, onChange) {
    const prevBtn = rootEl.querySelector('[data-step="prev"]');
    const nextBtn = rootEl.querySelector('[data-step="next"]');
    const valEl = rootEl.querySelector('.bp-stepper__val');
    const pipsEl = rootEl.querySelector('.bp-stepper__pips');
    let index = 0;

    function render() {
      const current = options[index];
      valEl.textContent = current.label;
      valEl.classList.remove('is-step');
      void valEl.offsetWidth;
      valEl.classList.add('is-step');
      pipsEl.innerHTML = options.map((_, i) => `<i class="${i === index ? 'is-on' : ''}"></i>`).join('');
    }

    function step(delta) {
      index = (index + delta + options.length) % options.length;
      render();
      onChange?.(options[index], index);
    }

    prevBtn.addEventListener('click', () => step(-1));
    nextBtn.addEventListener('click', () => step(1));
    valEl.addEventListener('click', () => step(1));
    rootEl.addEventListener('wheel', (event) => {
      event.preventDefault();
      step(event.deltaY > 0 ? 1 : -1);
    }, { passive: false });

    render();
    return {
      getValue: () => options[index].value,
      setValue: (val) => {
        const found = options.findIndex((opt) => opt.value === val);
        if (found >= 0) {
          index = found;
          render();
        }
      }
    };
  }

  function bindSwitch(rootEl, initialOn, onToggle) {
    const offBtn = rootEl.querySelector('[data-val="off"]');
    const onBtn = rootEl.querySelector('[data-val="on"]');
    let state = Boolean(initialOn);

    function render() {
      offBtn.classList.toggle('is-off-active', !state);
      onBtn.classList.toggle('is-on-active', state);
      offBtn.setAttribute('aria-pressed', String(!state));
      onBtn.setAttribute('aria-pressed', String(state));
    }

    offBtn.addEventListener('click', () => {
      if (!state) return;
      state = false;
      render();
      onToggle?.(state);
    });
    onBtn.addEventListener('click', () => {
      if (state) return;
      state = true;
      render();
      onToggle?.(state);
    });

    render();
    return { set: (val) => { state = Boolean(val); render(); } };
  }

  function showToast(shellEl, message) {
    let toast = shellEl.querySelector('.bp-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'bp-toast';
      shellEl.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('is-visible'), 1700);
  }

  function copyChipText(item) {
    const payload = item.text || item.name;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(payload).catch(() => {});
    }
  }

  window.CapriBackpack = Object.assign(window.CapriBackpack || {}, {
    icons,
    kindIcon,
    initStage,
    attachDropZone,
    bindStepper,
    bindSwitch,
    showToast,
    copyChipText
  });
})();
