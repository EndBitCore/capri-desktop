// CAPRI inventory markup, imported from the supplied prototype.
// The desktop controller binds these controls to the persistent chip store.
export function mountInventoryView(root) {
  root.innerHTML = `<header class="inventory-header">
    <button id="inventory-back" type="button" aria-label="Назад" title="Назад · Alt+←"><i data-lucide="arrow-left"></i></button>
    <button id="inventory-root" type="button" aria-label="В инвентарь" title="В инвентарь"><i data-lucide="house"></i></button>
    <nav id="inventory-path" aria-label="Путь к папке"></nav>
    <span id="inventory-count" role="status"></span>
  </header>
  <div id="desktop-wrap">
    <div id="vault-grid" class="vault-grid">
      <div id="grid-layer"></div>
      <div id="items-layer"></div>
    </div>
  </div>

  <div id="vault-folder-preview" popover="manual" role="dialog" aria-label="Содержимое папки">
    <div class="popup-header">
      <button type="button" class="popup-title" id="popup-title">Папка</button>
      <div class="popup-meta" id="popup-meta">0</div>
    </div>
    <div class="popup-list" id="popup-list"></div>
  </div>

  <dialog id="file-preview" role="dialog" aria-modal="true" aria-label="Просмотр медиа">
    <div class="media-dialog">
      <div class="media-head">
        <div class="media-title-wrap">
          <span class="media-badge" id="media-badge">JPG</span>
          <span class="media-name" id="preview-title">file.jpg</span>
        </div>
        <button class="c-btn" id="preview-close" type="button">✕</button>
      </div>
      <div class="media-stage" id="preview-content"></div>
      <div class="media-video-bar" id="media-video-bar" hidden>
        <button class="c-btn primary" id="media-play-btn" type="button">▶</button>
        <div class="media-progress" id="media-progress">
          <div class="media-progress-fill" id="media-progress-fill"></div>
          <input id="media-seek" type="range" min="0" max="1000" value="0" aria-label="Перемотка видео">
        </div>
        <span class="media-time" id="media-time">00:00 / 00:42</span>
      </div>
      <div class="media-foot">
        <div class="inventory-preview-actions">
          <button type="button" class="c-btn" id="preview-open">Открыть файл</button>
          <button type="button" class="c-btn" id="preview-fix" hidden>Исправить текст</button>
          <button type="button" class="c-btn primary" id="preview-save" hidden>Сохранить текст</button>
        </div>
        <span class="media-sub" id="media-sub">14,2 КБ • Фото</span>
        <div class="media-nav">
          <button class="c-btn" id="preview-prev" type="button">← Пред</button>
          <button class="c-btn" id="preview-next" type="button">След →</button>
        </div>
      </div>
    </div>
  </dialog>`;
}
