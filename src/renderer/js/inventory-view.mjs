// CAPRI inventory markup, imported from the supplied prototype.
// The desktop controller binds these controls to the persistent chip store.
export function mountInventoryView(root) {
  root.innerHTML = `<header class="inventory-header">
    <button id="inventory-back" type="button" aria-label="Назад" data-workspace-aria-label title="Назад · Alt+←" data-workspace-title><i data-lucide="arrow-left"></i></button>
    <button id="inventory-root" type="button" aria-label="В инвентарь" data-workspace-aria-label title="В инвентарь" data-workspace-title><i data-lucide="house"></i></button>
    <nav id="inventory-path" aria-label="Путь к папке" data-workspace-aria-label></nav>
    <span id="inventory-count" role="status"></span>
  </header>
  <div id="desktop-wrap">
    <div id="vault-grid" class="vault-grid">
      <div id="grid-layer"></div>
      <div id="items-layer"></div>
    </div>
  </div>

  <div id="vault-folder-preview" popover="manual" role="dialog" aria-label="Содержимое папки" data-workspace-aria-label>
    <div class="popup-header">
      <button type="button" class="popup-title" id="popup-title" data-workspace-label>Папка</button>
      <div class="popup-meta" id="popup-meta">0</div>
    </div>
    <div class="popup-list" id="popup-list"></div>
  </div>

  <dialog id="file-preview" role="dialog" aria-modal="true" aria-label="Просмотр медиа" data-workspace-aria-label>
    <div class="media-dialog">
      <div class="media-head">
        <div class="media-title-wrap">
          <span class="media-badge" id="media-badge">JPG</span>
          <span class="media-name" id="preview-title">file.jpg</span>
        </div>
        <button class="c-btn" id="preview-close" title="Закрыть" data-workspace-title type="button">✕</button>
      </div>
      <div class="media-stage" id="preview-content"></div>
      <div class="media-video-bar" id="media-video-bar" hidden>
        <button class="c-btn primary" id="media-play-btn" type="button" aria-label="Воспроизведение и пауза" data-workspace-aria-label><span></span><span></span></button>
        <div class="media-progress" id="media-progress">
          <div class="media-progress-fill" id="media-progress-fill"></div>
          <input id="media-seek" data-native-skip type="range" min="0" max="1000" value="0" aria-label="Перемотка видео" data-workspace-aria-label>
        </div>
        <button id="media-mute" type="button" title="Выключить звук" data-workspace-title><i data-lucide="volume-2"></i></button>
        <input id="media-volume" data-native-skip type="range" min="0" max="100" value="80" aria-label="Громкость" data-workspace-aria-label>
        <span class="media-time" id="media-time">00:00 / 00:00</span>
        <button id="media-expand" type="button" title="Развернуть видео" data-workspace-title><i data-lucide="maximize"></i></button>
      </div>
      <dl class="preview-properties">
        <div><dt data-workspace-label>Формат</dt><dd id="preview-format"></dd></div>
        <div><dt data-workspace-label>Размер</dt><dd id="media-sub"></dd></div>
        <div><dt data-workspace-label>Разрешение</dt><dd id="preview-resolution"></dd></div>
        <div><dt data-workspace-label>Папка</dt><dd id="preview-folder"></dd></div>
      </dl>
      <div class="media-foot">
        <div class="inventory-preview-actions">
          <button type="button" class="c-btn" id="preview-open" data-workspace-label>Открыть файл</button>
          <button type="button" class="c-btn" id="preview-fix" hidden data-workspace-label>Исправить текст</button>
          <button type="button" class="c-btn primary" id="preview-save" hidden data-workspace-label>Сохранить текст</button>
        </div>

        <div class="media-nav">
          <button class="c-btn" id="preview-prev" type="button" data-workspace-label>← Пред</button>
          <button class="c-btn" id="preview-next" type="button" data-workspace-label>След →</button>
        </div>
      </div>
    </div>
  </dialog>`;
}
