
    // --- VAULT DATA (Strictly CAPRI Theme) ---
    let folders = [];
    let files = [];

    // --- UI STATE ---
    let state = {
      currentFolderId: null, // null = ALL FOLDERS
      history: [null],
      historyIndex: 0,
      searchQuery: '',
      activeCategory: 'ALL',
      sortBy: 'manual',
      controlsCollapsed: false,
      sidebarCollapsed: false,
      pinnedOnTop: false,
      activePreviewId: null
    };

    // --- INIT ---
    window.addEventListener('DOMContentLoaded', () => {
      lucide.createIcons();
      spawnCapriShards();
      renderAll();
    });

    // --- AMBIENT CONFETTI SHARDS (Strictly Crimson, Acid Green, Violet) ---
    function renderSlotIndicators() {
      document.getElementById('totalChipsBadge').textContent = files.length + ' ЧИП.';
      document.getElementById('sectorCountText').textContent = folders.length;
      vaultRenderDisk();
    }

    // --- NAVIGATION ---
    function navigateToFolder(folderId, pushHistory = true) {
      const changed = state.currentFolderId !== folderId;
      state.currentFolderId = folderId;
      if (pushHistory) {
        state.history = state.history.slice(0, state.historyIndex + 1);
        state.history.push(folderId);
        state.historyIndex = state.history.length - 1;
      }
      renderAll();
      if (changed) animateVaultNavigation(5);
    }

    function navBack() {
      if (state.historyIndex > 0) {
        state.historyIndex--;
        state.currentFolderId = state.history[state.historyIndex];
        renderAll();
        animateVaultNavigation(-5);
      }
    }

    function navForward() {
      if (state.historyIndex < state.history.length - 1) {
        state.historyIndex++;
        state.currentFolderId = state.history[state.historyIndex];
        renderAll();
        animateVaultNavigation(5);
      }
    }

    function navUp() {
      if (state.currentFolderId !== null) {
        navigateToFolder(null);
      }
    }

    function resetVault() {
      state.searchQuery = '';
      document.getElementById('searchInput').value = '';
      document.getElementById('clearSearchBtn').classList.add('hidden');
      setCategory('ALL');
      navigateToFolder(null);
      showToast('СБРОС В КОРНЕВОЙ РАЗДЕЛ');
    }

    function updateNavButtons() {
      document.getElementById('btnBack').disabled = state.historyIndex <= 0;
      document.getElementById('btnForward').disabled = state.historyIndex >= state.history.length - 1;
      document.getElementById('btnUp').disabled = state.currentFolderId === null;
    }

    function renderBreadcrumbs() {
      const container = document.getElementById('breadcrumbsContainer');
      const footerPath = document.getElementById('footerPathText');

      let html = `
        <button onclick="navigateToFolder(null)"
          class="cyber-btn px-2.5 py-0.5 font-display font-bold text-xs uppercase cut-badge cursor-pointer ${state.currentFolderId === null ? 'bg-[#221836] text-[#F8EEF3] border-b-2 border-[#26FF7A]' : 'text-[#A48FA2] hover:text-white'}">
          ВСЕ ПАПКИ
        </button>
      `;

      if (state.currentFolderId) {
        const folder = folders.find(f => f.id === state.currentFolderId);
        if (folder) {
          html += `
            <span class="text-[#F51657] font-mono-tech text-xs">/</span>
            <span class="px-2.5 py-0.5 bg-[#F51657] text-[#07050B] font-display font-extrabold text-xs uppercase cut-badge">
              ${vaultEscape(folder.name)}
            </span>
          `;
          footerPath.textContent = `Все папки / ${folder.name}`;
        }
      } else {
        footerPath.textContent = 'Все папки';
      }

      container.innerHTML = html;
    }

    // --- COLLAPSIBLE CONTROLS & SCREEN EXPANSION ---
    function toggleSidebar() {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      document.getElementById('sidebarSlot').classList.toggle('is-collapsed', state.sidebarCollapsed);
      document.getElementById('btnToggleSidebar').setAttribute('aria-expanded', String(!state.sidebarCollapsed));
    }

    function togglePinOnTop() {
      state.pinnedOnTop = !state.pinnedOnTop;
      const btn = document.getElementById('btnPinTop');
      if (state.pinnedOnTop) {
        btn.classList.add('bg-[#092e1f]', 'text-[#26FF7A]');
        btn.classList.remove('text-[#A48FA2]');
        showToast('ОКНО ЗАКРЕПЛЕНО ПОВЕРХ');
      } else {
        btn.classList.remove('bg-[#092e1f]', 'text-[#26FF7A]');
        btn.classList.add('text-[#A48FA2]');
        showToast('ЗАКРЕПЛЕНИЕ СНЯТО');
      }
    }

    function toggleFullscreen() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }

    // --- LEFT EXPLORER TREE ---
    function renderSidebar() {
      const tree = document.getElementById('sidebarTree');
      const isRoot = state.currentFolderId === null;

      let html = `
        <div onclick="navigateToFolder(null)"
          class="flex items-center justify-between px-3 py-2 cursor-pointer transition border-l-2 ${isRoot ? 'bg-[#221836] border-[#26FF7A] text-[#26FF7A]' : 'border-transparent text-[#A48FA2] hover:bg-[#171024] hover:text-white'}">
          <div class="flex items-center gap-2.5 truncate">
            <i data-lucide="layout-grid" class="w-4 h-4 shrink-0"></i>
            <span class="font-display font-bold text-xs tracking-wide truncate">Все папки</span>
          </div>
          <span class="font-mono-tech text-xs font-bold">${files.length}</span>
        </div>
      `;

      folders.forEach(folder => {
        const count = files.filter(f => f.folderId === folder.id).length;
        const active = state.currentFolderId === folder.id;
        html += `
          <div onclick="navigateToFolder('${folder.id}')"
            class="flex items-center justify-between px-3 py-2 cursor-pointer transition border-l-2 ${active ? 'bg-[#221836] border-[#F51657] text-white' : 'border-transparent text-[#A48FA2] hover:bg-[#171024] hover:text-white'}">
            <div class="flex items-center gap-2.5 truncate">
              <i data-lucide="folder" class="w-4 h-4 shrink-0 ${active ? 'text-[#F51657]' : 'text-[#A48FA2]'}"></i>
              <span class="font-display font-semibold text-xs tracking-wide truncate">${vaultEscape(folder.name)}</span>
            </div>
            <span class="font-mono-tech text-xs ${active ? 'text-[#26FF7A] font-bold' : 'text-[#544b70]'}">${count}</span>
          </div>
        `;
      });

      tree.innerHTML = html;
      lucide.createIcons();
    }

    // --- FILTER & SEARCH ---
    function handleSearch(val) {
      state.searchQuery = val.trim().toLowerCase();
      document.getElementById('clearSearchBtn').classList.toggle('hidden', state.searchQuery === '');
      renderVault();
    }

    function clearSearch() {
      document.getElementById('searchInput').value = '';
      handleSearch('');
    }

    function setCategory(cat) {
      const changed = state.activeCategory !== cat;
      state.activeCategory = cat;
      document.querySelectorAll('.cat-tab').forEach(btn => {
        if (btn.dataset.cat === cat) {
          btn.classList.add('bg-[#F51657]', 'text-[#07050B]');
          btn.classList.remove('text-[#A48FA2]');
        } else {
          btn.classList.remove('bg-[#F51657]', 'text-[#07050B]');
          btn.classList.add('text-[#A48FA2]');
        }
      });
      renderVault();
      if (changed) animateVaultNavigation(3);
    }

    function animateVaultNavigation(offset) {
      if (document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      for (const id of ['foldersGrid', 'filesGrid', 'emptyState']) {
        const region = document.getElementById(id);
        region.getAnimations().forEach(animation => animation.cancel());
        region.animate([
          {opacity:.55, transform:`translateX(${offset}px)`},
          {opacity:1, transform:'none'},
        ], {duration:180, easing:'cubic-bezier(.16,1,.3,1)'});
      }
    }

    function vaultFormatColor(file) {
      if (/^(JPG|JPEG|JPE)$/.test(file.ext)) return 'jpeg';
      if (/^(PNG|GIF|WEBP|AVIF|HEIC|BMP|SVG)$/.test(file.ext)) return 'image';
      if (/^(MP4|WEBM|MOV|MKV|AVI|M4V|MPEG)$/.test(file.ext)) return 'video';
      if (/^(MP3|WAV|OGG|FLAC|M4A|AAC)$/.test(file.ext)) return 'audio';
      if (/^(ZIP|RAR|7Z|GZ|TAR|XZ|BZ2)$/.test(file.ext)) return 'archive';
      if (/^(PDF|DOCX?|XLSX?|PPTX?|TXT|MD|CSV|RTF)$/.test(file.ext) || file.category === 'TEXT') return 'document';
      if (file.category === 'LINKS' || /^(URL|LNK)$/.test(file.ext)) return 'link';
      return file.category === 'MEDIA' ? 'image' : 'file';
    }

    // --- MAIN VAULT DECK RENDER ---
    function renderAll() {
      renderSlotIndicators();
      renderBreadcrumbs();
      renderSidebar();
      renderVault();
      updateNavButtons();
    }

    function renderVault() {
      const foldersSection = document.getElementById('foldersSection');
      const foldersGrid = document.getElementById('foldersGrid');
      const filesGrid = document.getElementById('filesGrid');
      const emptyState = document.getElementById('emptyState');
      const sectionTag = document.getElementById('activeSectionTag');
      const sectionHint = document.getElementById('activeSectionHint');
      const chipsHeading = document.getElementById('chipsSectionHeading');

      // 1. Update Active Header
      if (state.currentFolderId === null) {
        sectionTag.textContent = 'ВСЕ ПАПКИ';
        sectionHint.textContent = '// ДЕКА ХРАНЕНИЯ ПАПОК И ЧИПОВ ДАННЫХ';
        chipsHeading.innerHTML = `<span class="w-2 h-2 bg-[#26FF7A] inline-block"></span> ЧИПЫ ДАННЫХ В ХРАНИЛИЩЕ`;
      } else {
        const currentFolder = folders.find(f => f.id === state.currentFolderId);
        if (currentFolder) {
          sectionTag.textContent = currentFolder.name;
          sectionHint.textContent = `// ${currentFolder.desc.toUpperCase()}`;
          chipsHeading.innerHTML = `<span class="w-2 h-2 bg-[#F51657] inline-block"></span> ЧИПЫ СЕКЦИИ: ${vaultEscape(currentFolder.name)}`;
        }
      }

      // 2. Show the folders immediately under this level.
      const matchingFolders = folders.filter(f =>
        (f.parentId || null) === state.currentFolderId && (
        !state.searchQuery ||
        f.name.toLowerCase().includes(state.searchQuery) ||
        f.desc.toLowerCase().includes(state.searchQuery)
      ));

      if (matchingFolders.length > 0 && state.activeCategory === 'ALL') {
        foldersSection.classList.remove('hidden');
        foldersGrid.innerHTML = matchingFolders.map((folder, idx) => {
          const count = files.filter(f => f.folderId === folder.id).length;
          return `
            <div draggable="true" data-folder-id="${folder.id}" onclick="navigateToFolder('${folder.id}')"
              style="--idx: ${idx};"
              class="folder-cartridge-wrap animate-item-in cursor-pointer group">
              
              <div class="folder-cartridge p-3.5 flex flex-col justify-between min-h-[122px]">
                <div class="flex items-center justify-between gap-2 mb-2">
                  <!-- Crimson Folder Header Tag (Exact match to screenshot #2) -->
                  <span class="bg-[#F51657] text-[#07050B] font-display font-extrabold text-xs px-3 py-0.5 cut-badge uppercase tracking-wider truncate">
                    ${vaultEscape(folder.name)}
                  </span>
                  <span class="bg-[#07050B] text-[#26FF7A] font-mono-tech text-xs font-bold px-2 py-0.5">
                    ${count}
                  </span>
                </div>

                <p class="font-mono-tech text-[11px] text-[#A48FA2] line-clamp-1 my-1">
                  ${vaultEscape(folder.desc)}
                </p>

                <div class="flex items-center justify-between pt-2 border-t border-[#241b3d] font-mono-tech text-[10px]">
                  <span class="text-[#544b70]">СЛОТ // DIR</span>
                  <span class="text-[#26FF7A] font-bold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                    ОТКРЫТЬ <i data-lucide="chevron-right" class="w-3 h-3"></i>
                  </span>
                </div>
              </div>

            </div>
          `;
        }).join('');
      } else {
        foldersSection.classList.add('hidden');
      }

      // 3. Filter & Sort Chips
      let filteredFiles = files.filter(file => {
        const inFolder = state.currentFolderId === null || file.folderId === state.currentFolderId;
        const inCat = state.activeCategory === 'ALL' || file.category === state.activeCategory;
        const inSearch = !state.searchQuery ||
          file.name.toLowerCase().includes(state.searchQuery) ||
          file.ext.toLowerCase().includes(state.searchQuery) ||
          file.notes.toLowerCase().includes(state.searchQuery) || (file.tags || []).join(' ').toLowerCase().includes(state.searchQuery);
        return inFolder && inCat && inSearch;
      });

      const sortVal = state.sortBy;
      filteredFiles.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (sortVal === 'name') return a.name.localeCompare(b.name);
        if (sortVal === 'type') return a.ext.localeCompare(b.ext);
        if (sortVal === 'size') return b.sizeNum - a.sizeNum;
        return 0;
      });


      // 4. Render Data Chips
      if (filteredFiles.length === 0) {
        filesGrid.innerHTML = '';
        emptyState.classList.remove('hidden');
      } else {
        emptyState.classList.add('hidden');
        const offset = (state.currentFolderId === null && state.activeCategory === 'ALL') ? matchingFolders.length : 0;

        filesGrid.innerHTML = filteredFiles.map((file, idx) => {
          const parentFolder = folders.find(f => f.id === file.folderId);
          return `
            <div draggable="true"
              data-chip-id="${file.id}"
              onclick="openChipPreview('${file.id}')"
              style="--idx: ${idx + offset};"
              class="chip-card-wrap animate-item-in cursor-pointer group">

              <div data-format="${vaultFormatColor(file)}" class="chip-card p-3.5 flex flex-col justify-between min-h-[164px]">
                <div class="flex items-center justify-between gap-1 mb-2.5">
                  <!-- Crimson Format Badge (JPG / MP4 / TXT / URL / ZIP) -->
                  <span class="vault-format-badge font-mono-tech font-extrabold text-[11px] px-2.5 py-0.5 cut-badge">
                    ${vaultEscape(file.ext)}
                  </span>
                  <span class="vault-card-folder font-mono-tech text-[10px] text-[#A48FA2] truncate max-w-[105px]">
                    ${parentFolder ? vaultEscape(parentFolder.name) : ''}
                  </span>
                  <button type="button" class="vault-file-export" draggable="true"
                    title="Перетащить в Проводник или выбрать папку" aria-label="Перенести файл из хранилища">
                    <i data-lucide="folder-output"></i>
                  </button>
                </div>

                <!-- Inner Chip Preview Bay (Matching screenshot #2 dark inset frame) -->
                <div class="w-full h-20 bg-[#07050B] border border-[#241b3d]  mb-3 flex items-center justify-center relative overflow-hidden">
                  <div class="vault-media" ${["MEDIA", "FILES"].includes(file.category) ? `data-media-id="${file.id}" data-media-name="${vaultEscape(file.name)}"` : ""}>${getChipGraphicSVG(file)}</div>
                </div>

                <div>
                  <div class="font-mono-tech font-bold text-xs text-[#F8EEF3]  truncate transition">
                    <i class="vault-file-icon" data-lucide="${{visual_frame:"image",video_wave:"film",text_doc:"file-text",net_link:"link",archive_hex:"file"}[file.visual] || "file"}"></i>
                    ${vaultEscape(file.name)}
                  </div>
                  <div class="flex items-center justify-between mt-1 font-mono-tech text-[10px] text-[#544b70]">
                    <span>${file.size}</span>
                    <span>${file.date}</span>
                  </div>
                </div>
              </div>

            </div>
          `;
        }).join('');
      }

      lucide.createIcons();
    }

    // --- GRAPHIC PREVIEWS (Strictly CAPRI colors: #F51657, #26FF7A, #6E2BFF) ---
    function getChipGraphicSVG(file) {
      if (file.visual === 'visual_frame') {
        return `
          <svg class="w-24 h-14" viewBox="0 0 120 70" fill="none">
            <rect x="28" y="8" width="64" height="54" fill="#171024" stroke="#6E2BFF" stroke-width="1.5"/>
            <rect x="34" y="14" width="52" height="32" fill="#0E0914" stroke="#F51657" stroke-width="1"/>
            <circle cx="50" cy="26" r="5" fill="#26FF7A"/>
            <polyline points="36,42 52,28 66,38 76,24 84,42" stroke="#26FF7A" stroke-width="1.5" fill="none"/>
            <line x1="34" y1="53" x2="86" y2="53" stroke="#F51657" stroke-width="2"/>
          </svg>
        `;
      }
      if (file.visual === 'video_wave') {
        return `
          <svg class="w-28 h-14" viewBox="0 0 120 60" fill="none">
            <rect x="18" y="10" width="84" height="40" fill="#171024" stroke="#F51657" stroke-width="1.5"/>
            <polygon points="54,22 54,38 70,30" fill="#26FF7A"/>
            <line x1="24" y1="44" x2="96" y2="44" stroke="#6E2BFF" stroke-width="2"/>
            <line x1="24" y1="44" x2="58" y2="44" stroke="#26FF7A" stroke-width="2"/>
          </svg>
        `;
      }
      if (file.visual === 'archive_hex') {
        return `
          <div class="font-mono-tech text-[9px] leading-tight text-center">
            <div class="text-[#F51657] font-bold">0x7F // PACK</div>
            <div class="text-[#26FF7A] mt-0.5">[ VERIFIED ]</div>
          </div>
        `;
      }
      if (file.visual === 'net_link') {
        return `
          <div class="flex items-center gap-1.5 text-[#26FF7A]">
            <i data-lucide="link" class="w-5 h-5 text-[#F51657]"></i>
            <span class="font-mono-tech text-[10px] font-bold">NET://NODE</span>
          </div>
        `;
      }
      return `
        <div class="flex flex-col items-center">
          <i data-lucide="file-text" class="w-5 h-5 text-[#26FF7A] mb-1"></i>
          <span class="font-mono-tech text-[9px] text-[#A48FA2]">DATA_LOG</span>
        </div>
      `;
    }

    // --- MODALS & ACTIONS ---
    function openModal(id) {
      const modal = document.getElementById(id);
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function closeModal(id) {
      const modal = document.getElementById(id);
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function handleCreateFolder(e) {
      e.preventDefault();
      const nameEl = document.getElementById('inputFolderName');
      const descEl = document.getElementById('inputFolderDesc');

      const newFolder = {
        id: 'f_' + Date.now(),
        name: nameEl.value.trim().toUpperCase().replace(/\s+/g, '_'),
        desc: descEl.value.trim() || 'Пользовательская секция хранилища'
      };

      folders.push(newFolder);
      nameEl.value = '';
      descEl.value = '';
      closeModal('newFolderModal');
      renderAll();
      showToast(`СЕКЦИЯ [${newFolder.name}] СОЗДАНА`);
    }

    function quickPasteChip() {
      const targetFolderId = state.currentFolderId || folders[0].id;
      const hash = Math.random().toString(36).substring(2, 8).toUpperCase();
      const name = `$CLIP_${hash}.txt`;

      files.unshift({
        id: 'c_' + Date.now(),
        folderId: targetFolderId,
        name,
        ext: 'TXT',
        category: 'TEXT',
        size: '16 КБ',
        sizeNum: 0.016,
        date: '2077.11.10',
        visual: 'text_doc',
        notes: 'Блок данных, вставленный из буфера обмена.'
      });

      renderAll();
      showToast(`ВСТАВЛЕН ЧИП ${name}`);
    }

    // --- PREVIEW INSPECTOR ---
    function openChipPreview(fileId) {
      const file = files.find(f => f.id === fileId);
      if (!file) return;
      state.activePreviewId = fileId;

      const folder = folders.find(f => f.id === file.folderId);
      const formatTag = document.getElementById('previewFormatTag');
      formatTag.textContent = file.ext;
      formatTag.dataset.format = vaultFormatColor(file);
      document.getElementById('previewFileName').textContent = file.name;
      document.getElementById('previewFileSize').textContent = file.size;
      document.getElementById('previewFileFolder').textContent = folder ? folder.name : 'ВСЕ ПАПКИ';
      document.getElementById('previewFileDate').textContent = file.date;
      document.getElementById('previewFileNotes').textContent = file.notes;
      document.getElementById('previewGraphicBox').innerHTML = getChipGraphicSVG(file);

      const moveSel = document.getElementById('moveFolderSelect');
      moveSel.innerHTML = folders.map(f =>
        `<option value="${f.id}" ${f.id === file.folderId ? 'selected' : ''}>${vaultEscape(f.name)}</option>`
      ).join('');

      openModal('previewModal');
      lucide.createIcons();
    }

    function movePreviewedFile() {
      if (!state.activePreviewId) return;
      const targetId = document.getElementById('moveFolderSelect').value;
      const file = files.find(f => f.id === state.activePreviewId);
      const folder = folders.find(f => f.id === targetId);
      if (file && folder) {
        file.folderId = targetId;
        closeModal('previewModal');
        renderAll();
        showToast(`ПЕРЕМЕЩЕНО В [${vaultEscape(folder.name)}]`);
      }
    }

    function deletePreviewedFile() {
      if (!state.activePreviewId) return;
      const idx = files.findIndex(f => f.id === state.activePreviewId);
      if (idx !== -1) {
        const removed = files.splice(idx, 1)[0];
        closeModal('previewModal');
        renderAll();
        showToast(`ЧИП ${removed.name} УДАЛЁН`);
      }
    }

    // --- TOAST STATUS ---
    let toastTimer;
    function showToast(text) {
      const el = document.getElementById('toastFeedback');
      el.textContent = `[ ${text} ]`;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        el.textContent = '';
      }, 3200);
    }
  
