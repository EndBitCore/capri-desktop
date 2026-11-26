import { icon } from './icons.js';
const nativeIcons = new Map();
export function fileGlyph(path, dir = false, api = window.host || window.mf) {
  const wrap = document.createElement('span'); wrap.className = 'file-glyph panel__ficon';
  const ext = String(path).split('.').pop().toLowerCase();
  const groups = [ ['program', /^(exe|lnk|msi|cmd|bat|url)$/], ['image', /^(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/], ['audio', /^(mp3|wav|flac|m4a|ogg|opus)$/], ['video', /^(mp4|mkv|mov|avi|webm)$/], ['archive', /^(zip|7z|rar|gz|iso)$/], ['pdf', /^pdf$/], ['sheet', /^(xlsx?|csv|ods)$/], ['code', /^(js|ts|py|rs|cpp|cs|html|css|json)$/] ];
  const kind = dir ? 'folder' : groups.find(([, pattern]) => pattern.test(ext))?.[0] || 'file';
  wrap.append(icon(kind));
  if (!dir && ['program', 'image'].includes(kind) && api?.fileIcon) {
    if (nativeIcons.size > 300) nativeIcons.clear();
    if (!nativeIcons.has(path)) nativeIcons.set(path, Promise.resolve(api.fileIcon(path)).catch(() => ''));
    nativeIcons.get(path).then(url => { if (!url) return; const img = Object.assign(document.createElement('img'), { src: url, alt: '' }); img.onerror = () => wrap.replaceChildren(icon(kind)); wrap.replaceChildren(img); });
  }
  return wrap;
}
