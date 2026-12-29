const host = window.snip;
const $ = id => document.getElementById(id);
const desktop = $('desktop'), overlay = $('snip-overlay'), frame = $('snip-frame');
const panel = $('ai-panel-wrap'), lead = $('ai-panel-lead');
const output = $('ai-output'), outputText = $('ai-output-text'), outputTitle = $('ai-output-title');
const guideX = $('snip-guide-x'), guideY = $('snip-guide-y');
const windowHover = $('snip-window-hover');
let rect = null, drag = null, request = 0, volume = 0.7, toastTimer = 0, lastText = '';
let mode = 'rect', windows = [], workArea = null, hoveredWindow = null;
let regionAction = 'search';
let detached = false;
let cancelResultAnimation = null;
let pendingAnalysis = null;
let displayedTranslation = null;
let openingResult = false;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

let interfaceSound = null;
import('./sound-palette.mjs').then(({ interfaceAudio }) => { interfaceSound = interfaceAudio; }).catch(() => {});
function tone(freq, duration = 0.07, type = 'triangle', gain = 0.04) {
  if (volume > 0) interfaceSound?.tone({ f0: freq, f1: freq, dur: duration, vol: gain * volume });
}
function toast(message) {
  const el = $('capri-toast');
  el.textContent = message; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

async function openResult(url) {
  if (openingResult) return;
  openingResult = true;
  try { if (!await host.openUrl(url)) toast('Не удалось открыть ссылку.'); }
  catch { toast('Личный браузер не смог открыть страницу. Попробуйте ещё раз.'); }
  finally { openingResult = false; }
}

function point(event) {
  return { x: clamp(event.clientX, 0, innerWidth), y: clamp(event.clientY, 0, innerHeight) };
}

function draw(next) {
  const x = clamp(next.x, 0, innerWidth - 1), y = clamp(next.y, 0, innerHeight - 1);
  rect = { x, y, w: clamp(next.w, 1, innerWidth - x), h: clamp(next.h, 1, innerHeight - y) };
  frame.hidden = false;
  frame.classList.toggle('hud-below', y < 36);
  frame.style.left = `${rect.x}px`; frame.style.top = `${rect.y}px`;
  frame.style.width = `${rect.w}px`; frame.style.height = `${rect.h}px`;
  $('snip-hud-size').textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)} · X:${Math.round(rect.x)} Y:${Math.round(rect.y)}`;
  overlay.classList.add('has-selection');
}

function positionPanel() {
  if (detached) return;
  if (!rect || panel.hidden) return;
  const w = panel.offsetWidth, h = panel.offsetHeight || 180;
  const left = Math.max(12, Math.min(rect.x, innerWidth - w - 12));
  const below = rect.y + rect.h + 12;
  const above = rect.y - h - 12;
  const top = below + h < innerHeight - 12 ? below : above >= 12 ? above : Math.max(12, innerHeight - h - 12);
  const safeTop = clamp(top, 66, Math.max(66, innerHeight - h - 12));
  panel.style.left = `${Math.round(left)}px`; panel.style.top = `${Math.round(safeTop)}px`;
}

function reset() {
  host.cancelAnalysis();
  request++;
  pendingAnalysis = null;
  displayedTranslation = null;
  rect = drag = null; lastText = '';
  frame.hidden = panel.hidden = output.hidden = true;
  windowHover.hidden = true; hoveredWindow = null;
  frame.classList.remove('is-locked', 'is-analyzing');
  panel.classList.remove('is-visible');
  overlay.classList.remove('has-selection', 'is-locked', 'is-dragging', 'is-resizing');
  tone(420, 0.05);
}

function setMode(next) {
  regionAction = next === 'translate' ? 'translate' : 'search';
  mode = next === 'translate' ? 'rect' : next;
  reset();
  document.querySelectorAll('[data-snip-mode]').forEach(button => button.classList.toggle('is-active', button.dataset.snipMode === next));
  overlay.classList.toggle('is-window-mode', mode === 'window');
  $('snip-frame').querySelector('.snip-hud__tag').textContent = mode === 'full' ? 'ВЕСЬ ЭКРАН' : mode === 'window' ? 'ОКНО' : 'ОБЛАСТЬ';
  if (mode === 'window' && !windows.length) toast('Не удалось найти окна для выделения');
  if (mode === 'full') { draw(workArea || { x: 0, y: 0, w: innerWidth, h: innerHeight }); lock(); }
}

function hoverWindow(p) {
  hoveredWindow = windows.find(w => p.x >= w.x && p.x < w.x + w.w && p.y >= w.y && p.y < w.y + w.h) || null;
  windowHover.hidden = !hoveredWindow;
  if (!hoveredWindow) return;
  Object.assign(windowHover.style, {
    left: `${hoveredWindow.x}px`, top: `${hoveredWindow.y}px`,
    width: `${hoveredWindow.w}px`, height: `${hoveredWindow.h}px`,
  });
}

async function analyze(action = 'search', question = '') {
  if (!rect) return;
  if (pendingAnalysis?.action === action && pendingAnalysis.question === question) return;
  const region = `${rect.x},${rect.y},${rect.w},${rect.h}`;
  if (action === 'translate' && displayedTranslation === region) return;
  displayedTranslation = null;
  pendingAnalysis = { action, question };
  const id = ++request;
  frame.classList.add('is-analyzing');
  $('ai-panel').dataset.state = 'thinking';
  lead.textContent = action === 'search' ? 'Ищу изображение…' : action === 'translate' ? 'Перевожу текст…' : 'Разбираю область…';
  outputTitle.textContent = action === 'search' ? 'ПОИСК ПО ИЗОБРАЖЕНИЮ' : action === 'translate' ? 'ПЕРЕВОД' : 'АНАЛИЗ ОБЛАСТИ';
  if (!question) $('ai-sources').hidden = true;
  output.hidden = true; lastText = '';
  $('ai-output-stats').textContent = '';
  $('ai-copy-text').disabled = true;
  document.querySelectorAll('[data-ai-action]').forEach(button => button.classList.toggle('is-active', button.dataset.aiAction === action));
  positionPanel(); tone(540, 0.08, 'sine', 0.035);
  let result;
  try { result = await host.analyze({ rect: { ...rect }, action, question }); }
  catch (error) { result = { ok: false, error: error.message }; }
  if (id !== request) return;
  pendingAnalysis = null;
  if (result.ok && result.opened) { host.close(); return; }
  panel.hidden = false;
  panel.classList.add('is-visible');
  frame.classList.remove('is-analyzing');
  output.hidden = false;
  $('ai-panel').dataset.state = result.ok ? 'done' : 'error';
  lead.textContent = result.ok ? 'Готово' : action === 'search' ? 'Поиск по изображению не удался.' : 'Не удалось разобрать область.';
  lastText = result.ok ? String(result.text || '').trim() : '';
  if (action === 'translate' && result.ok) displayedTranslation = region;
  if (action === 'search') lastText = lastText.replace(/\\?\*\\?\*/g, '').replace(/^Поиск подтверждает(?: наличие)?\s*/i, '');
  if (action === 'explain') lastText = lastText.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1').replace(/^#{1,6}\s+/gm, '').replace(/^\s*[*•]\s+/gm, '');
  outputText.hidden = false;
  outputText.textContent = lastText || (result.ok ? 'В этой области ничего не удалось различить.' : (result.error || 'Проверьте модель зрения в настройках.'));
  const sources = $('ai-sources');
  sources.replaceChildren();
  if (action === 'search' && result.ok && Array.isArray(result.images)) {
    const grid = document.createElement('div'); grid.className = 'ai-image-results';
    for (const match of result.images) {
      if (!/^https:\/\//i.test(match.url) || !/^(?:https:\/\/|data:image\/(?:jpeg|png|webp);base64,)/i.test(match.image)) continue;
      const link = document.createElement('a'), thumb = document.createElement('img');
      link.href = match.url; link.title = match.title || 'Похожее изображение';
      link.addEventListener('click', event => { event.preventDefault(); openResult(match.url); });
      thumb.referrerPolicy = 'no-referrer';
      thumb.src = match.image; thumb.alt = match.title || 'Похожее изображение'; thumb.loading = 'lazy';
      thumb.addEventListener('load', () => {
        if (thumb.naturalWidth < 120 || thumb.naturalHeight < 80) link.remove();
      });
      thumb.addEventListener('error', () => { link.remove(); if (!grid.childElementCount) grid.previousElementSibling?.remove(); });
      const caption = document.createElement('span'); caption.textContent = match.title || new URL(match.url).hostname;
      link.append(thumb, caption); grid.append(link);
    }
    if (grid.childElementCount) {
      const label = document.createElement('strong'); label.className = 'ai-result-label'; label.textContent = 'Похожие изображения';
      sources.append(label, grid);
    }
  }
  if (result.ok && result.sources?.length) { const label = document.createElement('strong'); label.className = 'ai-result-label'; label.textContent = 'Страницы и источники'; sources.append(label); }
  for (const source of result.ok && Array.isArray(result.sources) ? result.sources : []) {
    if (!/^https?:\/\//i.test(source.url)) continue;
    const item = document.createElement('div'), link = document.createElement('a'), snippet = document.createElement('p');
    link.textContent = source.title; link.href = source.url;
    link.addEventListener('click', event => { event.preventDefault(); openResult(source.url); });
    snippet.textContent = source.snippet && !lastText.includes(source.snippet) ? source.snippet : '';
    item.append(link, snippet); sources.append(item);
  }
  if (result.ok && /^https:\/\/(?:[a-z0-9-]+\.)*google\.com\/search\?/i.test(result.searchUrl || '')) {
    const link = document.createElement('a');
    link.textContent = 'Полная выдача Google Lens';
    link.href = result.searchUrl;
    link.addEventListener('click', event => { event.preventDefault(); openResult(result.searchUrl); });
    sources.append(link);
  }
  sources.hidden = !sources.childElementCount;
  $('ai-copy-text').disabled = !lastText;
  $('ai-output-stats').textContent = lastText ? `${lastText.trim().split(/\s+/).length} СЛОВ · ${[...lastText].length} СИМВ.` : '';
  positionPanel(); tone(result.ok ? 980 : 280, 0.09);
  if (!detached && result.ok) await host.detach(panel.scrollHeight + 20);
  if (detached && lastText.length > 700 && !resultExpanded) expandResult.click();

}

function lock() {
  if (!rect || rect.w < 28 || rect.h < 28) { reset(); return; }
  overlay.classList.add('is-locked'); frame.classList.add('is-locked');
  panel.hidden = true;
  tone(880, 0.07);
  analyze(regionAction);
}

host.onInit(({ motion, volume: savedVolume, windows: availableWindows, workArea: area, initialMode }) => {
  document.documentElement.dataset.theme = 'capri';
  windows = Array.isArray(availableWindows) ? availableWindows : [];
  workArea = area || null;
  volume = Math.max(0, Math.min(1, Number(savedVolume) || 0));
  document.documentElement.dataset.motion = motion === 'reduced' ? 'reduced' : 'full';
  if (initialMode === 'translate') setMode('translate');
});

host.onDetached(() => {
  detached = true; drag = null;
  document.body.classList.add('snip-result-mode');
  panel.style.left = panel.style.top = '';
  panel.hidden = false;
  panel.classList.add('is-visible');
  $('ai-panel').classList.add('cp-pre');
  $('ai-clean').querySelector('span').textContent = 'Новая область';
});
host.onResultVisible(async () => {
  const effects = await import('./window-effects.mjs');
  const cp = await import('./cpfx.js');
  cp.setMotion(document.documentElement.dataset.motion);
  effects.configureWindowEffects({ volume });
  cancelResultAnimation = effects.windowArrival($('ai-panel'), { sound: false });
});
$('result-close').addEventListener('click', () => host.close());
let resultExpanded = false;
const expandResult = document.createElement('button');
expandResult.type = 'button';
expandResult.className = 'result-close';
expandResult.textContent = '↗';
expandResult.title = 'Развернуть';
expandResult.setAttribute('aria-label', 'Развернуть');
expandResult.onclick = () => {
  resultExpanded = !resultExpanded;
  expandResult.textContent = resultExpanded ? '↙' : '↗';
  expandResult.title = resultExpanded ? 'Свернуть' : 'Развернуть';
  expandResult.setAttribute('aria-label', expandResult.title);
  expandResult.setAttribute('aria-expanded', String(resultExpanded));
  host.expand(resultExpanded);
};
$('result-close').before(expandResult);

host.onReveal(() => {
  overlay.classList.add('is-active', 'is-entering');
  setTimeout(() => overlay.classList.remove('is-entering'), 760);
  tone(620, 0.08, 'sawtooth', 0.03);
});

host.onLeaving(async () => {
  request++;
  drag = null;
  if (detached) {
    cancelResultAnimation?.();
    const effects = await import('./window-effects.mjs');
    cancelResultAnimation = effects.sharpExit($('ai-panel'), () => host.closedReady(), { sound: false });
    return;
  }
  overlay.classList.remove('is-entering');
  overlay.classList.add('is-leaving');
});

overlay.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('.snip-top-dock,.ai-panel-wrap')) return;
  const p = point(event), handle = event.target.closest('.snip-handle');
  if (handle && rect) drag = { type: 'resize', dir: handle.dataset.dir, start: p, original: { ...rect } };
  else if (event.target.closest('.snip-frame') && rect) drag = { type: 'move', start: p, original: { ...rect } };
  else if (mode === 'window') {
    hoverWindow(p);
    if (hoveredWindow) { draw(hoveredWindow); windowHover.hidden = true; lock(); }
    return;
  }
  else if (mode === 'full') return;
  else {
    drag = { type: 'draw', start: p };
    draw({ x: p.x, y: p.y, w: 1, h: 1 });
  }
  request++; lastText = ''; pendingAnalysis = null;
  displayedTranslation = null;
  host.cancelAnalysis();
  panel.classList.remove('is-visible'); panel.hidden = true;
  frame.classList.remove('is-locked', 'is-analyzing'); overlay.classList.remove('is-locked');
  overlay.classList.add(drag.type === 'resize' ? 'is-resizing' : 'is-dragging');
  overlay.setPointerCapture(event.pointerId);
});

overlay.addEventListener('pointermove', event => {
  const p = point(event);
  guideX.style.top = `${p.y}px`; guideY.style.left = `${p.x}px`;
  if (!drag) {
    if (mode === 'window' && !event.target.closest('.snip-top-dock,.ai-panel-wrap,.snip-frame')) hoverWindow(p);
    else { windowHover.hidden = true; hoveredWindow = null; }
    return;
  }
  if (drag.type === 'draw') draw({ x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y) });
  else if (drag.type === 'move') draw({ ...drag.original,
    x: clamp(drag.original.x + p.x - drag.start.x, 0, innerWidth - drag.original.w),
    y: clamp(drag.original.y + p.y - drag.start.y, 0, innerHeight - drag.original.h) });
  else {
    const o = drag.original, dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    let left = o.x, right = o.x + o.w, top = o.y, bottom = o.y + o.h;
    if (drag.dir.includes('w')) left = clamp(o.x + dx, 0, right - 28);
    if (drag.dir.includes('e')) right = clamp(o.x + o.w + dx, left + 28, innerWidth);
    if (drag.dir.includes('n')) top = clamp(o.y + dy, 0, bottom - 28);
    if (drag.dir.includes('s')) bottom = clamp(o.y + o.h + dy, top + 28, innerHeight);
    draw({ x: left, y: top, w: right - left, h: bottom - top });
  }
});

overlay.addEventListener('pointerup', event => {
  if (!drag) return;
  overlay.releasePointerCapture(event.pointerId);
  overlay.classList.remove('is-dragging', 'is-resizing');
  drag = null;
  lock();
});
overlay.addEventListener('pointercancel', () => {
  if (!drag) return;
  reset();
});
overlay.addEventListener('pointerleave', () => { windowHover.hidden = true; hoveredWindow = null; });

document.querySelectorAll('[data-snip-mode]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.snipMode)));
$('snip-cancel').addEventListener('click', () => host.close());
$('ai-clean').addEventListener('click', () => detached ? host.restart() : reset());
$('ai-to-chat').addEventListener('click', async () => {
  try {
    if (rect && await host.toChat(rect)) { toast('Снимок отправлен в чат'); tone(1040); host.close(); }
    else toast('Не удалось отправить снимок в чат');
  } catch { toast('Не удалось отправить снимок в чат'); }
});
document.querySelectorAll('[data-ai-action]').forEach(button => button.addEventListener('click', () => analyze(button.dataset.aiAction)));
$('ai-prompt-form').addEventListener('submit', event => {
  event.preventDefault();
  const question = $('ai-prompt-input').value.trim();
  if (question) analyze('ask', question);
});
$('ai-copy-text').addEventListener('click', async () => {
  try {
    if (lastText && await host.copyText(lastText)) { toast('Ответ скопирован'); tone(1040); }
  } catch { toast('Не удалось скопировать текст'); }
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') host.close(); });
