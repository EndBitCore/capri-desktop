export function mountPanels(root) {
  const board = root.querySelector('#desktop-wrap');
  const body = document.createElement('div');
  body.className = 'win-body';
  board.before(body);
  body.insertAdjacentHTML('beforebegin',`
    <div class="inventory-tools">
      <label class="inventory-search"><i data-lucide="search"></i>
        <input id="inventory-search" type="search" placeholder="Поиск по хранилищу…" aria-label="Поиск по хранилищу">
      </label>
            <div class="folder-actions">
              <button type="button" id="create-folder" title="Создать папку">+ Виджет</button>
              <button type="button" id="import-file" title="Перенести файлы с диска">+ Файл</button>
            </div>
    </div>`);
  body.innerHTML = `        <aside class="win-sidebar" aria-label="Навигация хранилища">
          <div class="folder-index">
            <div class="side-section-label">Папки</div>
            <nav class="side-nav" id="widget-nav"></nav>
          </div>

          <div class="storage-box">
            <div class="storage-head">
              <span>ПАМЯТЬ VAULT</span>
              <strong id="storage-total-label">0 МБ / 2 ГБ</strong>
            </div>
            <div class="storage-bar">
              <div class="storage-seg-media" id="seg-media"></div>
              <div class="storage-seg-apps" id="seg-apps"></div>
              <div class="storage-seg-other" id="seg-other"></div>
            </div>
            <div class="storage-legend">
              <span><i></i>Медиа</span>
              <span><i></i>Прогр.</span>
              <span><i></i>Прочее</span>
            </div>
          </div>
        </aside>`;
  body.append(board);
}
