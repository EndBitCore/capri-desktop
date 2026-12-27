export function mountPanels(root) {
  const board = root.querySelector('#desktop-wrap');
  const body = document.createElement('div');
  body.className = 'win-body';
  board.before(body);
  body.insertAdjacentHTML('beforebegin',`
    <div class="inventory-tools">
      <label class="inventory-search"><i data-lucide="search"></i>
        <input id="inventory-search" type="search" placeholder="Поиск по хранилищу…" data-workspace-placeholder aria-label="Поиск по хранилищу" data-workspace-aria-label>
      </label>
            <div class="folder-actions">
              <button type="button" id="create-folder" title="Создать папку" data-workspace-title data-workspace-label>+ Папка</button>
              <button type="button" id="import-file" title="Перенести файлы с диска" data-workspace-title data-workspace-label>+ Файл</button>
              <button type="button" id="add-shortcut" title="Открывать папку по её исходному пути" data-workspace-title data-workspace-label>↗ Подключить папку</button>
            </div>
    </div>`);
  body.innerHTML = `        <aside class="win-sidebar" aria-label="Навигация хранилища" data-workspace-aria-label>
          <div class="folder-index">
            <div class="side-section-label" data-workspace-label>Папки</div>
            <nav class="side-nav" id="widget-nav"></nav>
          </div>

          <div class="storage-box">
            <div class="storage-head">
              <span data-workspace-label>ПАМЯТЬ VAULT</span>
              <strong id="storage-total-label" data-workspace-label>0 Б</strong>
            </div>
            <div class="storage-bar" role="img" aria-label="Распределение памяти хранилища" data-workspace-aria-label>
              <div class="storage-seg-media" id="seg-media"></div>
              <div class="storage-seg-apps" id="seg-apps"></div>
              <div class="storage-seg-other" id="seg-other"></div>
            </div>
            <div class="storage-legend">
              <span><i aria-hidden="true"></i>Медиа<output id="storage-media-size" data-workspace-label>0 Б</output></span>
              <span><i aria-hidden="true"></i>Прогр.<output id="storage-apps-size" data-workspace-label>0 Б</output></span>
              <span><i aria-hidden="true"></i>Прочее<output id="storage-other-size" data-workspace-label>0 Б</output></span>
            </div>
          </div>
        </aside>`;
  body.append(board);
}
