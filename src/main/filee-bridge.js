'use strict';
// Filee's MIT-licensed CLI is bundled with Capri so the wheel works without a separate installation.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const candidates = [
  path.join(process.resourcesPath || '', 'filee', 'filee-cli.exe'),
  path.join(__dirname, '..', '..', 'vendor', 'filee', 'filee-cli.exe'),
];
const executable = () => candidates.find((p) => fs.existsSync(p)) || null;
const localBin = () => { const exe = executable(); return exe ? path.join(path.dirname(exe), 'bin') : ''; };
const cache = new Map();
let catalogLoaded = false;
const mimeExt = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/tiff': 'tiff', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'application/pdf': 'pdf' };
function sourceIds({ paths = [], mimes = [], folders = false } = {}) {
  const ids = paths.map((p) => {
    try { if (fs.statSync(p).isDirectory()) return 'folder'; } catch { /* drop may still be in progress */ }
    return path.extname(p).slice(1).toLowerCase();
  });
  if (!ids.length) ids.push(...mimes.map((m) => mimeExt[String(m).toLowerCase()] || ''));
  if (folders) ids.push('folder');
  return [...new Set(ids.filter(Boolean))];
}
function invoke(args, onProgress = () => {}, signal = null) {
  const exe = executable();
  if (!exe) return Promise.reject(new Error('Filee не установлен'));
  return new Promise((resolve, reject) => {
    const bin = localBin();
    const child = spawn(exe, args, { windowsHide: true, shell: false,
      env: { ...process.env, PATH: bin ? `${bin}${path.delimiter}${process.env.PATH || ''}` : process.env.PATH },
    });
    let out = '', err = '', lineBuf = '';
    child.stdout.on('data', (d) => { out += d; if (out.length > 16 * 1024 * 1024) child.kill(); });
    child.stderr.on('data', (d) => {
      lineBuf += d;
      let n;
      while ((n = lineBuf.indexOf('\n')) >= 0) {
        const line = lineBuf.slice(0, n).trim(); lineBuf = lineBuf.slice(n + 1);
        try { const event = JSON.parse(line); if (event.event === 'progress') onProgress({ pct: Number(event.fraction) || 0 }); }
        catch { err = (err + line + '\n').slice(-3000); }
      }
    });
    signal?.addEventListener('abort', () => child.kill(), { once: true });
    child.once('error', reject);
    child.once('close', (code) => {
      try { resolve({ code, data: JSON.parse(out) }); }
      catch { reject(new Error((err || out || `Filee: код ${code}`).trim().slice(-300))); }
    });
  });
}
async function format(id) {
  warm();
  if (cache.has(id)) return cache.get(id);
  const promise = invoke(['formats', id, '--json']).then(({ data }) => data).catch(() => null);
  cache.set(id, promise);
  return promise;
}
function warm() {
  if (catalogLoaded) return cache.size > 0;
  catalogLoaded = true;
  const exe = executable();
  if (!exe) return false;
  try {
    const data = JSON.parse(fs.readFileSync(path.join(path.dirname(exe), 'formats-catalog.json'), 'utf8'));
    for (const [id, item] of Object.entries(data.formats || {})) cache.set(id, item);
    return cache.size > 0;
  } catch { return false; }
}
async function targetsFor(query) {
  if (!executable()) return null;
  const ids = sourceIds(query);
  if (!ids.length) return null;
  const formats = await Promise.all(ids.map(format));
  if (formats.some((f) => !f?.targets)) return null;
  return formats[0].targets.filter((target) => formats.every((f) => f.targets.includes(target)));
}
const TOOLS = {
  image: [
    ['rotate-left', 'ПОВЕРНУТЬ ↶', '90°'], ['rotate-right', 'ПОВЕРНУТЬ ↷', '90°'],
    ['rotate-180', 'ПОВЕРНУТЬ', '180°'], ['flip-horizontal', 'ОТРАЗИТЬ', 'ГОРИЗ.'],
    ['compress-image', 'СЖАТЬ', 'ИЗОБР.'], ['remove-background', 'УБРАТЬ ФОН', 'PNG'],
    ['trim-transparent', 'ОБРЕЗАТЬ КРАЯ', 'PNG'], ['grayscale', 'Ч/Б', 'IMAGE'],
    ['crop', 'ОБРЕЗАТЬ', 'ВЫБОР ОБЛАСТИ'], ['half-size', 'УМЕНЬШИТЬ', '50%'],
    ['merge-images', 'ОБЪЕДИНИТЬ', 'IMAGE'], ['trace-svg', 'ВЕКТОР SVG', 'SVG'],
    ['trace-line-art', 'КОНТУР SVG', 'SVG'], ['video-from-images', 'ВИДЕО ИЗ ФОТО', 'MP4'],
  ],
  video: [
    ['compress-video', 'СЖАТЬ ВИДЕО', 'MP4'], ['crop-video-auto', 'ОБРЕЗАТЬ КРАЯ', 'VIDEO'],
    ['crop-video-16-9', 'ОБРЕЗАТЬ 16:9', 'VIDEO'], ['extract-frames-png', 'КАДРЫ', 'PNG'],
    ['extract-audio', 'ИЗВЛЕЧЬ ЗВУК', 'M4A'], ['remove-metadata', 'УДАЛИТЬ ДАННЫЕ', 'VIDEO'],
    ['crop-video-9-16', 'ОБРЕЗАТЬ 9:16', 'VIDEO'], ['crop-video-1-1', 'ОБРЕЗАТЬ 1:1', 'VIDEO'],
    ['crop-video-4-3', 'ОБРЕЗАТЬ 4:3', 'VIDEO'], ['merge-videos', 'ОБЪЕДИНИТЬ', 'MP4'],
    ['extract-subtitles', 'СУБТИТРЫ', 'SRT'], ['caption-video', 'РАСПОЗНАТЬ РЕЧЬ', 'SRT'],
  ],
  audio: [
    ['compress-audio', 'СЖАТЬ АУДИО', 'M4A'], ['merge-audio', 'ОБЪЕДИНИТЬ', 'M4A'],
    ['remove-metadata', 'УДАЛИТЬ ДАННЫЕ', 'AUDIO'],
  ],
  pdf: [
    ['merge-pdf', 'ОБЪЕДИНИТЬ', 'PDF'], ['pdf-split', 'РАЗДЕЛИТЬ', 'PDF'],
    ['compress-pdf', 'СЖАТЬ', 'PDF'], ['pdf-rotate-left', 'ПОВЕРНУТЬ ↶', 'PDF'],
    ['pdf-rotate-right', 'ПОВЕРНУТЬ ↷', 'PDF'], ['pdf-long-image', 'ДЛИННАЯ КАРТИНКА', 'PNG'],
    ['pdf-nup-2', '2 НА ЛИСТ', 'PDF'], ['pdf-nup-4', '4 НА ЛИСТ', 'PDF'],
    ['searchable-pdf', 'РАСПОЗНАТЬ ТЕКСТ', 'PDF'], ['pdf-slides', 'СЛАЙДЫ', 'PPTX'],
  ],
  folder: [ ['to-iso', 'ПАПКУ В ISO', 'ISO'], ['to-zip', 'ПАПКУ В ZIP', 'ZIP'], ['to-7z', 'ПАПКУ В 7Z', '7Z'], ['to-tar', 'ПАПКУ В TAR', 'TAR'], ['to-tgz', 'ПАПКУ В TAR.GZ', 'TGZ'] ],
  archive: [ ['extract', 'РАСПАКОВАТЬ', 'ПАПКА'], ['to-zip', 'В ZIP', 'ZIP'], ['to-7z', 'В 7Z', '7Z'], ['to-tar', 'В TAR', 'TAR'], ['to-tgz', 'В TAR.GZ', 'TGZ'] ],
};
const IMAGE_IDS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tiff', 'avif', 'heic', 'jxl', 'psd']);
const VIDEO_IDS = new Set(['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'wmv', 'm4v', 'mpg', 'mpeg', '3gp', 'ts']);
const AUDIO_IDS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus', 'wma', 'aiff']);
const ARCHIVE_IDS = new Set(['zip', '7z', 'rar', 'tar', 'tgz', 'gz', 'iso', 'cab']);
function toolsFor(query) {
  const ids = sourceIds(query);
  const kind = ids.length && ids.every((id) => id === 'folder') ? 'folder'
    : ids.length && ids.every((id) => IMAGE_IDS.has(id)) ? 'image'
      : ids.length && ids.every((id) => VIDEO_IDS.has(id)) ? 'video'
        : ids.length && ids.every((id) => AUDIO_IDS.has(id)) ? 'audio'
          : ids.length && ids.every((id) => id === 'pdf') ? 'pdf'
            : ids.length && ids.every((id) => ARCHIVE_IDS.has(id)) ? 'archive' : null;
  const entries = (TOOLS[kind] || []).filter(([id]) => id !== 'crop' || ids.every((ext) => ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)));
  return [ ...entries.map(([id, label, sub]) => ({ id: `filee:${id}`, label, sub })),
    { id: 'filee:zip-all', label: 'ОДИН ZIP', sub: 'АРХИВ' } ];
}
async function run(paths, { to = '', preset = '' }, { onProgress = () => {}, signal = null } = {}) {
  const args = ['convert', ...paths, ...(preset ? ['--preset', preset] : ['--to', to]), '--json'];
  const { data } = await invoke(args, onProgress, signal);
  const outs = [], errors = [];
  for (const item of data.files || []) {
    if (item.state === 'done') outs.push(...(item.outputs || []));
    else if (item.state === 'failed') errors.push({ file: item.source, error: item.error || 'Filee не смог обработать файл' });
  }
  return { ok: outs.length > 0, outs, errors };
}
module.exports = { executable, warm, sourceIds, targetsFor, toolsFor, run };
