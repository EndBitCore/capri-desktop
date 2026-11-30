'use strict';

// (v108) Her file converter: hold Ctrl and drag a file (or several) — a wheel of formats comes up under the pointer
// (wheel.js), you let go on one and she converts them there and then, next to the originals. Pictures, video and
// sound by ffmpeg (ffmpeg-static, already with her for inspect_file); Word, Excel and PowerPoint by Office itself
// (when it's installed); a picture or a text into a PDF by her own Chromium (printToPDF); a PDF's text by pdf-parse.
// Nothing leaves the PC. The original is never touched; a file of that name already there is never overwritten.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

// what a file is, by its extension
const KINDS = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'tif', 'tiff', 'avif', 'jfif'],
  video: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'wmv', 'm4v', 'mpg', 'mpeg', '3gp', 'ts'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus', 'wma', 'aiff'],
  doc: ['docx', 'doc', 'rtf', 'odt'],
  sheet: ['xlsx', 'xls', 'csv', 'ods'],
  slides: ['pptx', 'ppt', 'odp'],
  text: ['txt', 'md', 'html', 'htm', 'log', 'json', 'xml'],
  pdf: ['pdf'],
};
// what each kind can become (the wheel's sectors, at most 8)
const TARGETS = {
  image: ['png', 'jpg', 'webp', 'gif', 'pdf', 'ico', 'bmp', 'tiff'],
  video: ['mp4', 'webm', 'mkv', 'mov', 'gif', 'mp3', 'wav', 'avi'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'opus'],
  doc: ['pdf', 'docx', 'txt', 'rtf', 'odt'],
  sheet: ['pdf', 'xlsx', 'csv', 'ods'],
  slides: ['pdf', 'pptx', 'png'],
  text: ['pdf', 'docx', 'html', 'txt'],
  pdf: ['docx', 'txt'],
};
// what a dragged file's MIME type says (all the wheel knows before the drop)
const MIME_KIND = [
  [/^image\//, 'image'], [/^video\//, 'video'], [/^audio\//, 'audio'], [/^application\/pdf$/, 'pdf'],
  [/wordprocessingml|msword|rtf|opendocument\.text/, 'doc'],
  [/spreadsheetml|ms-excel|text\/csv|opendocument\.spreadsheet/, 'sheet'],
  [/presentationml|ms-powerpoint|opendocument\.presentation/, 'slides'],
  [/^text\/|json|xml/, 'text'],
];

const extOf = (file) => path.extname(String(file)).slice(1).toLowerCase();
function kindOf(file) {
  const e = extOf(file);
  return Object.keys(KINDS).find((k) => KINDS[k].includes(e)) || null;
}
const kindOfMime = (mime) => MIME_KIND.find(([re]) => re.test(String(mime || '')))?.[1] || null;

/** The wheel's choices for these files (paths) or these MIME types: { kind, targets } — one kind only, or none. */
function targetsFor({ paths = [], mimes = [] } = {}) {
  const kinds = new Set([...paths.map(kindOf), ...mimes.map(kindOfMime)].filter(Boolean));
  if (kinds.size !== 1) return { kind: null, targets: [] };
  const kind = [...kinds][0];
  // the format they already are isn't offered (when they all are the same)
  const fromMime = (m) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/tiff': 'tiff', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'application/pdf': 'pdf' })[String(m).toLowerCase()] || '';
  const own = new Set([...paths.map(extOf), ...mimes.map(fromMime)].filter(Boolean).map((e) => (e === 'jpeg' || e === 'jfif' ? 'jpg' : e === 'tif' ? 'tiff' : e)));
  const list = TARGETS[kind].filter((t) => !(own.size === 1 && own.has(t)));
  return { kind, targets: list };
}

// The reverse side of the wheel contains file operations, not output formats.
const ACTIONS = {
  image: [
    { id: 'image-half', label: 'УМЕНЬШИТЬ', sub: '50%' },
    { id: 'image-double', label: 'УВЕЛИЧИТЬ', sub: '200%' },
    { id: 'image-clean', label: 'БЕЗ МЕТАДАННЫХ', sub: 'IMAGE' },
  ],
  video: [
    { id: 'video-small', label: 'СЖАТЬ ВИДЕО', sub: 'MP4' },
    { id: 'video-mute', label: 'БЕЗ ЗВУКА', sub: 'MP4' },
    { id: 'video-frame', label: 'КАДР', sub: 'PNG' },
  ],
  audio: [
    { id: 'audio-normal', label: 'ВЫРОВНЯТЬ', sub: 'ЗВУК' },
    { id: 'audio-small', label: 'СЖАТЬ АУДИО', sub: 'MP3' },
    { id: 'audio-mono', label: 'МОНО', sub: 'WAV' },
  ],
};
function actionsFor(query = {}) {
  const { kind } = targetsFor(query);
  return [{ id: 'zip', label: 'ОДИН ZIP', sub: 'АРХИВ' }, ...(ACTIONS[kind] || [])];
}

// a name of its own next to the original: "фото.png", or "фото (2).png" when that's taken
function outPath(file, ext) {
  const dir = path.dirname(file);
  const base = path.basename(file, path.extname(file));
  let out = path.join(dir, `${base}.${ext}`);
  for (let i = 2; fs.existsSync(out) || out.toLowerCase() === String(file).toLowerCase(); i++) out = path.join(dir, `${base} (${i}).${ext}`);
  return out;
}

function ffmpegPath() {
  for (const bundled of [
    path.join(process.resourcesPath || '', 'filee', 'bin', 'ffmpeg.exe'),
    path.join(__dirname, '..', '..', 'vendor', 'filee', 'bin', 'ffmpeg.exe'),
  ]) if (fs.existsSync(bundled)) return bundled;
  try {
    const p = require('ffmpeg-static');
    const real = p && p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    if (real && fs.existsSync(real)) return real;
  } catch { /* not installed */ }
  return 'ffmpeg';
}

// ffmpeg's arguments to make `to` out of a file of `kind`
function ffArgs(kind, to) {
  const still = kind === 'image';
  switch (to) {
    case 'png': return [];
    case 'jpg': return ['-q:v', '2', ...(still ? ['-vf', 'format=yuvj444p'] : [])];
    case 'webp': return still ? ['-quality', '90'] : ['-c:v', 'libwebp', '-quality', '80', '-loop', '0'];
    case 'gif': return still ? [] : ['-vf', 'fps=12,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0'];
    case 'bmp': case 'tiff': return [];
    case 'ico': return ['-vf', 'scale=256:256:force_original_aspect_ratio=decrease'];
    case 'mp4': return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'];
    case 'webm': return ['-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-c:a', 'libopus', '-b:a', '128k'];
    case 'mkv': return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k'];
    case 'mov': return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'];
    case 'avi': return ['-c:v', 'mpeg4', '-q:v', '3', '-c:a', 'libmp3lame', '-q:a', '3'];
    case 'mp3': return ['-vn', '-c:a', 'libmp3lame', '-q:a', '2'];
    case 'wav': return ['-vn', '-c:a', 'pcm_s16le'];
    case 'ogg': return ['-vn', '-c:a', 'libvorbis', '-q:a', '5'];
    case 'flac': return ['-vn', '-c:a', 'flac'];
    case 'm4a': return ['-vn', '-c:a', 'aac', '-b:a', '192k'];
    case 'opus': return ['-vn', '-c:a', 'libopus', '-b:a', '128k'];
    default: return null;
  }
}

/** ffmpeg on one file, its progress (0…1) as it goes (from the length it reports and where it's got to). */
function ffmpeg(file, out, args, onPct, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath(), ['-hide_banner', '-nostdin', '-y', '-i', file, ...args, '-progress', 'pipe:1', '-nostats', out], { windowsHide: true });
    let total = 0;
    let err = '';
    child.stderr.on('data', (d) => {
      err = (err + d).slice(-4000);
      const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
      if (m && !total) total = (+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1e6;
    });
    child.stdout.on('data', (d) => {
      const m = /out_time_(?:us|ms)=(\d+)/.exec(String(d));
      if (m && total) onPct(Math.min(0.99, Number(m[1]) / total));
    });
    signal?.addEventListener('abort', () => child.kill(), { once: true });
    child.on('error', (e) => reject(/ENOENT/.test(e.message) ? new Error('ffmpeg не найден: запустите Start Capri.cmd (он докачает)') : e));
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(out)) return resolve(out);
      try { fs.rmSync(out, { force: true }); } catch { /* fine */ }
      if (args.includes('-vn') && /does not contain any stream|matches no streams|Invalid argument|Output file #0 does not contain/i.test(err)) return reject(new Error('в нём нет звука'));
      reject(new Error((err.split(/\r?\n/).filter(Boolean).pop() || `ffmpeg: код ${code}`).slice(0, 200)));
    });
  });
}

// Office, through its own COM (installed Word / Excel / PowerPoint): opened hidden, saved as, closed
const q = (s) => String(s).replace(/'/g, "''");
const WORD = { pdf: 17, docx: 16, txt: 2, rtf: 6, odt: 23 };
const EXCEL = { xlsx: 51, csv: 6, ods: 60 };
async function office(kind, file, out, to) {
  if (process.platform !== 'win32') throw new Error('только в Windows');
  const { ps } = require('./doctor');
  let script = '';
  if (kind === 'doc' || kind === 'text' || kind === 'pdf') {
    if (!(to in WORD)) throw new Error(`Word не сохраняет в ${to}`);
    script = `$w = New-Object -ComObject Word.Application; $w.Visible = $false; $w.DisplayAlerts = 0; try { $d = $w.Documents.Open('${q(file)}', $false, $true, $false); $d.SaveAs2('${q(out)}', ${WORD[to]}); $d.Close($false); 'DONE' } finally { $w.Quit() }`;
  } else if (kind === 'sheet') {
    script = `$x = New-Object -ComObject Excel.Application; $x.Visible = $false; $x.DisplayAlerts = $false; try { $b = $x.Workbooks.Open('${q(file)}', 0, $true); ${to === 'pdf' ? `$b.ExportAsFixedFormat(0, '${q(out)}')` : `$b.SaveAs('${q(out)}', ${EXCEL[to]})`}; $b.Close($false); 'DONE' } finally { $x.Quit() }`;
  } else if (kind === 'slides') {
    const fmt = { pdf: 32, pptx: 24, png: 18 }[to];
    if (!fmt) throw new Error(`PowerPoint не сохраняет в ${to}`);
    script = `$p = New-Object -ComObject PowerPoint.Application; try { $s = $p.Presentations.Open('${q(file)}', $true, $false, $false); $s.SaveAs('${q(out)}', ${fmt}); $s.Close(); 'DONE' } finally { $p.Quit() }`;
  } else throw new Error('нечем');
  const res = await ps(script, 5 * 60000);
  if (/DONE/.test(res.output) && fs.existsSync(out)) return out;
  if (/80040154|not registered|ComObject|COM/i.test(res.output)) throw new Error('нужен Microsoft Office (Word / Excel / PowerPoint)');
  throw new Error(res.output.split(/\r?\n/).filter(Boolean).pop()?.slice(0, 200) || 'Office не смог');
}

// a picture or a text as a PDF page, by her own Chromium (a page of its own in a hidden window, printed to PDF)
async function toPdf(kind, file, out) {
  const { BrowserWindow } = require('electron');
  const { pathToFileURL } = require('node:url');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-conv-'));
  const win = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { sandbox: true, javascript: false } });
  try {
    let html;
    if (kind === 'image') {
      let src = file;
      if (/^(tif|tiff|avif)$/.test(extOf(file))) { // Chromium can't show these: through a PNG first
        src = path.join(tmp, 'page.png');
        await ffmpeg(file, src, [], () => {});
      }
      html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:0}html,body{margin:0;height:100%}img{display:block;width:100%;height:100vh;object-fit:contain}</style></head><body><img src="${pathToFileURL(src).href}"></body></html>`;
    } else {
      const text = fs.readFileSync(file, 'utf8');
      html = /^html?$/.test(extOf(file)) ? text : `<!doctype html><html><head><meta charset="utf-8"></head><body><pre style="white-space:pre-wrap;font:12px/1.45 Consolas,monospace;margin:0">${text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])}</pre></body></html>`;
    }
    const page = path.join(tmp, 'page.html');
    fs.writeFileSync(page, html);
    await win.loadFile(page);
    const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: kind === 'image' ? { marginType: 'none' } : { marginType: 'default' } });
    fs.writeFileSync(out, pdf);
    return out;
  } finally {
    setTimeout(() => { try { if (!win.isDestroyed()) win.destroy(); } catch { /* gone */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* fine */ } }, 200);
  }
}

/** One file to `to`. Its new path; throws with a plain reason. onPct(0…1) as it goes. */
async function convertOne(file, to, { onPct = () => {}, signal = null } = {}) {
  const kind = kindOf(file);
  if (!kind) throw new Error('не знаю этот формат');
  if (!fs.existsSync(file)) throw new Error('файла уже нет');
  const out = outPath(file, to);
  if (kind === 'image' || kind === 'video' || kind === 'audio') {
    if (to === 'pdf' && kind === 'image') return toPdf(kind, file, out);
    const args = ffArgs(kind, to);
    if (!args) throw new Error(`в ${to.toUpperCase()} не умею`);
    return ffmpeg(file, out, args, onPct, signal);
  }
  if (kind === 'text' && to === 'pdf') return toPdf(kind, file, out);
  if (kind === 'text' && (to === 'txt' || to === 'html')) {
    const text = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(out, to === 'html' ? `<!doctype html><meta charset="utf-8"><pre>${text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])}</pre>` : text);
    return out;
  }
  if (kind === 'pdf' && to === 'txt') {
    const data = await require('pdf-parse')(fs.readFileSync(file));
    fs.writeFileSync(out, String(data.text || ''));
    return out;
  }
  return office(kind, file, out, to);
}

/** Several files to `to`, one after another. onProgress({ done, total, pct, out, error }). { ok, outs, errors } */
async function convertAll(paths, to, { onProgress = () => {}, signal = null } = {}) {
  const outs = [];
  const errors = [];
  for (let i = 0; i < paths.length; i++) {
    if (signal?.aborted) break;
    try {
      const out = await convertOne(paths[i], to, { signal, onPct: (p) => onProgress({ done: i, total: paths.length, pct: (i + p) / paths.length }) });
      outs.push(out);
      onProgress({ done: i + 1, total: paths.length, pct: (i + 1) / paths.length, out });
    } catch (err) {
      errors.push({ file: paths[i], error: err.message });
      onProgress({ done: i + 1, total: paths.length, pct: (i + 1) / paths.length, error: err.message });
    }
  }
  return { ok: outs.length > 0, outs, errors };
}

const ACTION_ARGS = {
  'image-half': ['-vf', 'scale=trunc(iw/2):trunc(ih/2)'],
  'image-double': ['-vf', 'scale=iw*2:ih*2'],
  'image-clean': ['-map_metadata', '-1'],
  'video-small': ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '29', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k'],
  'video-mute': ['-an', '-c:v', 'copy'],
  'video-frame': ['-frames:v', '1'],
  'audio-normal': ['-af', 'loudnorm', '-vn'],
  'audio-small': ['-vn', '-c:a', 'libmp3lame', '-b:a', '96k'],
  'audio-mono': ['-vn', '-ac', '1', '-c:a', 'pcm_s16le'],
};
const ACTION_EXT = { 'video-small': 'mp4', 'video-mute': 'mp4', 'video-frame': 'png', 'audio-small': 'mp3', 'audio-mono': 'wav' };
const ACTION_SUFFIX = { 'image-half': '50%', 'image-double': '200%', 'image-clean': 'clean', 'video-small': 'small', 'video-mute': 'silent', 'video-frame': 'frame', 'audio-normal': 'normal', 'audio-small': 'small', 'audio-mono': 'mono', crop: 'crop' };
function actionPath(file, id, ext = extOf(file)) {
  const base = path.basename(file, path.extname(file));
  const named = path.join(path.dirname(file), `${base} (${ACTION_SUFFIX[id]}).${ext}`);
  return outPath(named, ext);
}
async function cropFile(file, rect, size, onPct = () => {}) {
  const x = Math.max(0, Math.min(size.width - 1, Math.floor(rect.x * size.width)));
  const y = Math.max(0, Math.min(size.height - 1, Math.floor(rect.y * size.height)));
  const w = Math.max(1, Math.min(size.width - x, Math.round(rect.width * size.width)));
  const h = Math.max(1, Math.min(size.height - y, Math.round(rect.height * size.height)));
  return ffmpeg(file, actionPath(file, 'crop'), ['-vf', `crop=${w}:${h}:${x}:${y}`], onPct);
}
async function zipFiles(paths) {
  if (process.platform !== 'win32') throw new Error('ZIP доступен в Windows');
  const { ps } = require('./doctor');
  const out = outPath(paths[0], 'zip');
  const script = `Compress-Archive -LiteralPath @(${paths.map((p) => `'${q(p)}'`).join(',')}) -DestinationPath '${q(out)}' -ErrorAction Stop`;
  await ps(script, 5 * 60000);
  if (!fs.existsSync(out)) throw new Error('ZIP не создан');
  return out;
}
async function runAction(paths, id, { onProgress = () => {}, signal = null } = {}) {
  const files = (Array.isArray(paths) ? paths : []).filter((p) => typeof p === 'string' && fs.existsSync(p));
  if (!files.length) return { ok: false, outs: [], errors: [{ error: 'файла уже нет' }] };
  if (!actionsFor({ paths: files }).some((a) => a.id === id)) return { ok: false, outs: [], errors: [{ error: 'действие недоступно для этих файлов' }] };
  if (id === 'zip') {
    try { const out = await zipFiles(files); onProgress({ done: 1, total: 1, pct: 1, out }); return { ok: true, outs: [out], errors: [] }; }
    catch (err) { return { ok: false, outs: [], errors: [{ file: files[0], error: err.message }] }; }
  }
  const outs = [], errors = [];
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const file = files[i];
    try {
      const ext = ACTION_EXT[id] || extOf(file);
      const out = await ffmpeg(file, actionPath(file, id, ext), ACTION_ARGS[id], (pct) => onProgress({ done: i, total: files.length, pct: (i + pct) / files.length }), signal);
      outs.push(out);
      onProgress({ done: i + 1, total: files.length, pct: (i + 1) / files.length, out });
    } catch (err) { errors.push({ file, error: err.message }); onProgress({ done: i + 1, total: files.length, pct: (i + 1) / files.length, error: err.message }); }
  }
  return { ok: outs.length > 0, outs, errors };
}

// ---- the Ctrl + drag watch: a tiny PowerShell (C# inside) that tells when the left button is down and dragging
// with Ctrl held ("drag x y", physical pixels), and when it's let go ("up x y"). It looks 25 times a second at rest,
// 60 while the button is down; the CPU never notices.
const WATCH = `if (-not ('CapriDrag' -as [type])) { Add-Type -ReferencedAssemblies UIAutomationClient,UIAutomationTypes,WindowsBase -TypeDefinition @'
using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Automation;
public static class CapriDrag {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X; public int Y; }
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder name, int capacity);
  [DllImport("user32.dll")] static extern uint GetDoubleClickTime();
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
  static string ClassName(IntPtr h) {
    var name = new StringBuilder(128);
    GetClassName(h, name, name.Capacity);
    return name.ToString();
  }
  static bool IsDesktopBackground(P p) {
    var view = WindowFromPoint(p);
    if (ClassName(view) != "SysListView32") return false;
    if (ClassName(GetAncestor(view, 1)) != "SHELLDLL_DefView") return false;
    var root = ClassName(GetAncestor(view, 2));
    if (root != "Progman" && root != "WorkerW") return false;
    try {
      var hit = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
      var control = hit.Current.ControlType;
      return control == ControlType.List || control == ControlType.Pane;
    } catch { return false; }
  }
  static bool IsFile(P p) {
    try {
      var item = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
      for (var e = item; e != null; e = TreeWalker.ControlViewWalker.GetParent(e)) {
        var type = e.Current.ControlType;
        if (type != ControlType.ListItem && type != ControlType.DataItem) continue;
        if (String.IsNullOrWhiteSpace(e.Current.Name)) return false;
        return Process.GetProcessById(e.Current.ProcessId).ProcessName.Equals("explorer", StringComparison.OrdinalIgnoreCase);
      }
    } catch { }
    return false;
  }
  public static void Run() {
    bool down = false, armed = false, file = false, tabDown = false; int sx = 0, sy = 0;
    bool desktopClick = false;
    int clickX = 0, clickY = 0;
    int toleranceX = Math.Max(2, GetSystemMetrics(36) / 2);
    int toleranceY = Math.Max(2, GetSystemMetrics(37) / 2);
    var clock = Stopwatch.StartNew();
    long lastDesktopClick = -GetDoubleClickTime() - 1L;
    long pressedAt = 0;
    while (true) {
      bool lb = (GetAsyncKeyState(1) & 0x8000) != 0, ct = (GetAsyncKeyState(0x11) & 0x8000) != 0, sp = (GetAsyncKeyState(0x20) & 0x8000) != 0;
      bool tab = (GetAsyncKeyState(0x09) & 0x8000) != 0, shift = (GetAsyncKeyState(0x10) & 0x8000) != 0;
      P p; GetCursorPos(out p);
      if (lb && !down) {
        down = true; armed = false; file = IsFile(p); sx = p.X; sy = p.Y;
        desktopClick = !file && !ct && !shift && GetAsyncKeyState(0x12) >= 0 && IsDesktopBackground(p);
        pressedAt = clock.ElapsedMilliseconds;
        if (!desktopClick) lastDesktopClick = -GetDoubleClickTime() - 1L;
        Console.Out.WriteLine("click " + p.X + " " + p.Y); Console.Out.Flush();
      }
      else if (lb && down && file && !armed && (ct || sp) && Math.Abs(p.X - sx) + Math.Abs(p.Y - sy) > 14) { armed = true; Console.Out.WriteLine("drag " + p.X + " " + p.Y + " " + (sp ? "space" : "ctrl")); Console.Out.Flush(); }
      else if (!lb && down) {
        down = false;
        if (armed) { Console.Out.WriteLine("up " + p.X + " " + p.Y); Console.Out.Flush(); }
        armed = false;
        var maxTime = GetDoubleClickTime();
        if (desktopClick && Math.Abs(p.X - sx) <= toleranceX && Math.Abs(p.Y - sy) <= toleranceY && clock.ElapsedMilliseconds - pressedAt <= maxTime) {
          if (pressedAt - lastDesktopClick <= maxTime && Math.Abs(sx - clickX) <= toleranceX && Math.Abs(sy - clickY) <= toleranceY) {
            Console.Out.WriteLine("desktop " + p.X + " " + p.Y); Console.Out.Flush();
            lastDesktopClick = -maxTime - 1L;
          } else {
            lastDesktopClick = pressedAt; clickX = sx; clickY = sy;
          }
        } else lastDesktopClick = -maxTime - 1L;
        desktopClick = false;
      }
      else if (desktopClick && (Math.Abs(p.X - sx) > toleranceX || Math.Abs(p.Y - sy) > toleranceY)) desktopClick = false;
      if (armed && tab && !tabDown) { Console.Out.WriteLine(shift ? "page 0 0" : "flip 0 0"); Console.Out.Flush(); }
      tabDown = tab;
      Thread.Sleep(down ? 16 : 40);
    }
  }
}
'@
}
[CapriDrag]::Run()`;

function watchDrags({ onDrag, onUp, onFlip = () => {}, onPage = () => {}, onClick = () => {}, onDesktopDoubleClick = () => {} }) {
  if (process.platform !== 'win32') return { stop() {} };
  let child = null;
  let stopped = false;
  let restarts = 0;
  const start = () => {
    child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(WATCH, 'utf16le').toString('base64')], { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let at;
      while ((at = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, at).trim();
        buf = buf.slice(at + 1);
        const m = /^(drag|up|flip|page|click|desktop)\s+(-?\d+)\s+(-?\d+)(?:\s+(space|ctrl))?$/.exec(line);
        if (!m) continue;
        const pt = { x: Number(m[2]), y: Number(m[3]) };
        if (m[1] === 'click') onClick(pt);
        else if (m[1] === 'desktop') onDesktopDoubleClick(pt);
        else if (m[1] === 'drag') onDrag(pt, m[4]);
        else if (m[1] === 'flip') onFlip();
        else if (m[1] === 'page') onPage();
        else onUp(pt);
      }
    });
    child.on('exit', () => { if (!stopped && restarts++ < 5) setTimeout(start, 2000); });
  };
  start();
  return { stop() { stopped = true; try { child?.kill(); } catch { /* gone */ } } };
}

module.exports = { KINDS, TARGETS, kindOf, kindOfMime, targetsFor, actionsFor, actionPath, outPath, ffArgs, convertOne, convertAll, cropFile, runAction, watchDrags };
