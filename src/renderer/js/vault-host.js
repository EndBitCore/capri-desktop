'use strict';
// Keep the supplied vault interface connected to Capri's persistent chip store.
const vaultHost = window.chip;
let vaultRefreshVersion = 0;
let vaultLastSnapshot;
const vaultSizeFormat = new Intl.NumberFormat('ru', {maximumFractionDigits:1});
const vaultDateFormat = new Intl.DateTimeFormat('ru');
function vaultEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
async function vaultRefresh() {
  const version = ++vaultRefreshVersion;
  try {
    const data = await vaultHost.state();
    if (version !== vaultRefreshVersion) return;
    const snapshot = JSON.stringify([data.tabs, data.items]);
    if (snapshot === vaultLastSnapshot) return;
    vaultLastSnapshot = snapshot;
    folders = data.tabs.map(t => ({id: t.id, name: t.name, parentId:t.parentId || null, desc: 'Секция хранилища Capri'}));
    files = data.items.map(item => {
      const category = {media:'MEDIA', text:'TEXT', link:'LINKS'}[item.kind] || 'FILES';
      return {tags:item.tags || [], pinned:!!item.pinned, id:item.id, folderId:item.tabId, name:item.name, ext:item.name.split('.').pop().toUpperCase(),
        category, size: vaultSizeFormat.format((item.bytes || 0)/1024) + ' КБ',
        sizeNum:(item.bytes || 0)/1048576, date:vaultDateFormat.format(item.created || Date.now()),
        visual: {MEDIA:/\.(mp4|webm|mov)$/i.test(item.name)?'video_wave':'visual_frame', TEXT:'text_doc', LINKS:'net_link', FILES:'archive_hex'}[category],
        notes:item.text || (item.tags || []).join(', ') || 'Файл в хранилище Capri'};
    });
    if (state.currentFolderId && !folders.some(f => f.id === state.currentFolderId)) state.currentFolderId = null;
    renderAll();
  } catch (error) { showToast(error.message); }
}
async function vaultAction(name, input) {
  const result = await vaultHost.action(name, input);
  if (result?.ok === false) throw Error(result.error || 'Операция не выполнена');
  await vaultRefresh();
  return result;
}
async function vaultTry(task) {
  try { return await task(); } catch (error) { showToast(error.message || String(error)); }
}
handleCreateFolder = function(event) {
  event.preventDefault();
  vaultTry(async () => {
    const input = document.getElementById('inputFolderName');
    await vaultAction('createTab', {name:input.value.trim(), parentId:null});
    input.value = '';
    closeModal('newFolderModal');
    showToast('ПАПКА СОЗДАНА');
  });
};
quickPasteChip = () => vaultTry(() => vaultAction('capture', {tabId:state.currentFolderId || folders[0]?.id, move:true}));
movePreviewedFile = () => vaultTry(async () => {
  await vaultAction('moveToTab', {id:state.activePreviewId, tabId:document.getElementById('moveFolderSelect').value});
  closeModal('previewModal');
});
deletePreviewedFile = () => vaultTry(async () => {
  await vaultAction('delete', {id:state.activePreviewId});
  closeModal('previewModal');
});
async function vaultImportFiles(paths, tabId, foldersAsTabs = false, text) {
  const result = await vaultHost.add({files:paths, text, tabId, foldersAsTabs, move:true});
  if (!result?.ok) throw Error(result?.error || 'Не удалось перенести файлы');
  await vaultRefresh();
  if (result.tabs?.length === 1) navigateToFolder(result.tabs[0].id);
  else animateVaultNavigation(5);
  if (result.tabs?.length) showToast('ПАПКИ ДОБАВЛЕНЫ В ХРАНИЛИЩЕ');
  else showToast('ПЕРЕНЕСЕНО В ХРАНИЛИЩЕ');
  return result;
}
togglePinOnTop = () => vaultTry(async () => {
  const result = await vaultHost.windowControl('pin-top');
  if (!result?.ok) throw Error('Не удалось закрепить окно');
  state.pinnedOnTop = result.pinned;
  showToast(result.pinned ? 'ОКНО ЗАКРЕПЛЕНО' : 'ЗАКРЕПЛЕНИЕ СНЯТО');
});
toggleFullscreen = () => vaultHost.maximize();
window.addEventListener('DOMContentLoaded', () => {
  const openButton = document.createElement('button');
  openButton.className = 'cyber-btn px-3 py-1.5 bg-[#6E2BFF] text-white font-mono-tech text-xs';
  openButton.textContent = 'ОТКРЫТЬ';
  openButton.onclick = () => vaultTry(() => vaultAction('open', {id:state.activePreviewId}));
  document.getElementById('moveFolderSelect').parentElement.appendChild(openButton);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') for (const id of ['previewModal','newFolderModal']) closeModal(id);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !e.target.closest?.('input,textarea,select,dialog')) { e.preventDefault(); quickPasteChip(); }
  });
  vaultHost.onChanged(vaultRefresh);
  vaultHost.onError(error => showToast(String(error)));
  vaultRefresh();
});

let vaultDisk = null;
function vaultRenderDisk() {
  const percent = vaultDisk?.total ? Math.round(vaultDisk.used / vaultDisk.total * 100) : 0;
  const format = bytes => (bytes / 1073741824).toLocaleString('ru', {maximumFractionDigits:1}) + ' ГБ';
  document.getElementById('slotUsageText').textContent = vaultDisk ? percent + '%' : '—';
  for (const id of ['sidebarSlotGrid', 'headerSlotIndicators']) {
    const bar = document.getElementById(id);
    bar.className = 'disk-meter';
    bar.setAttribute('role','progressbar'); bar.setAttribute('aria-label','Занято на диске хранилища');
    bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');bar.setAttribute('aria-valuenow',percent);
    bar.innerHTML = `<span style="width:${percent}%"></span>`;
  }
  document.getElementById('diskFreeText').textContent = vaultDisk ? format(vaultDisk.free) + ' свободно из ' + format(vaultDisk.total) : 'Диск недоступен';
}
const vaultPreviewCache = new Map();
const vaultPreviewQueue = new Set();
let vaultPreviewWorkers = 0;

function vaultPumpPreviews() {
  while (vaultPreviewWorkers < 2 && vaultPreviewQueue.size) {
    const [element] = vaultPreviewQueue;
    vaultPreviewQueue.delete(element);
    if (!element.isConnected) continue;
    vaultPreviewWorkers++;
    vaultLoadPreview(element).finally(() => {
      vaultPreviewWorkers--;
      vaultPumpPreviews();
    });
  }
}

async function vaultLoadPreview(element) {
  const id = element.dataset.mediaId;
  if (!vaultPreviewCache.has(id)) {
    if (vaultPreviewCache.size >= 300) vaultPreviewCache.delete(vaultPreviewCache.keys().next().value);
    vaultPreviewCache.set(id, vaultHost.preview(id).catch(() => ''));
  }
  const url = await vaultPreviewCache.get(id);
  if (!element.isConnected || !url?.startsWith('data:image/')) return;
  const img = new Image();
  img.alt = element.dataset.mediaName || 'Превью';
  img.decoding = 'async';
  img.draggable = false;
  img.onload = () => {
    if (!element.isConnected) return;
    element.replaceChildren(img);
    element.classList.toggle('is-video', /\.(mp4|webm|mov|mkv|avi)$/i.test(img.alt));
  };
  img.src = url;
}

const vaultPreviewObserver = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    vaultPreviewObserver.unobserve(target);
    vaultPreviewQueue.add(target);
  }
  vaultPumpPreviews();
}, {rootMargin:'64px'});
function vaultObserveCards() {
  vaultPreviewObserver.disconnect();
  document.querySelectorAll('#filesGrid [data-media-id]').forEach(element => vaultPreviewObserver.observe(element));
}
const vaultOriginalPreview = openChipPreview;
openChipPreview = function(id) {
  vaultOriginalPreview(id);
  const box=document.getElementById('previewGraphicBox');
  const file = files.find(item => item.id === id);
  if (!file || !['MEDIA', 'FILES'].includes(file.category)) return;
  const image = document.createElement('div');
  image.className = 'vault-media vault-media-large';
  image.dataset.mediaId = id;
  image.dataset.mediaName = file.name;
  image.append(...box.childNodes);
  box.append(image);
  vaultLoadPreview(image);
};
async function vaultUpdateDisk() {
  try { vaultDisk=await vaultHost.diskUsage(); } catch { vaultDisk=null; }
  vaultRenderDisk();
}
window.addEventListener('DOMContentLoaded',()=>{
  vaultUpdateDisk();
  setInterval(vaultUpdateDisk,30000);
  vaultHost.onChanged(vaultUpdateDisk);
});
const vaultRenderCards = renderVault;
renderVault = function() { vaultRenderCards(); vaultObserveCards(); };
