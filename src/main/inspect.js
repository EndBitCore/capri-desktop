'use strict';

// Her look into any file you give her (pctools.js inspect_file): what it is and what is in it.
//   a video: a few frames from all along it, in one picture for her eyes, and what is said in it, by her ears
//   audio: what is said in it          a picture (any format): what it shows
//   a document, PDF, text or code: what it says          an archive: what's inside
//   a program: who made it, its version, whether it's signed          a folder: what's in it
// Pictures and sound are taken apart by ffmpeg (ffmpeg-static, downloaded with her other parts by npm install).
// Nothing leaves the PC unless her brain is an online one (then the frames go to it, like any picture she sees).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');

const OUT_MAX = 6000; // characters of text she gets back
const LISTEN_MAX = 300; // seconds of a video or a song she listens to
const CHUNK = 25; // seconds her ears take at once

const KINDS = [
  ['image', /^(png|jpe?g|gif|webp|bmp|ico|tiff?|heic|heif|avif|jfif)$/], ['svg', /^svg$/],
  ['video', /^(mp4|mkv|avi|mov|webm|wmv|flv|m4v|mpe?g|3gp|ts)$/],
  ['audio', /^(mp3|wav|ogg|flac|m4a|aac|opus|wma|aiff?)$/], ['pdf', /^pdf$/], ['document', /^(docx|odt|rtf|doc)$/],
  ['spreadsheet', /^(xlsx?|ods|csv|tsv)$/], ['slides', /^(pptx?|odp)$/], ['text', /^(txt|md|log|ini|cfg|conf|srt|vtt)$/],
  ['code', /^(js|mjs|cjs|ts|tsx|jsx|py|java|cs|cpp|c|h|hpp|go|rs|rb|php|html?|css|json|xml|ya?ml|toml|sh|ps1|bat|cmd|sql|lua|kt|swift)$/],
  ['archive', /^(zip|rar|7z|tar|gz|tgz|bz2|xz|iso|cab)$/], ['program', /^(exe|msi|appx|msix|dll|sys)$/], ['shortcut', /^(lnk|url)$/],
  ['3d / project', /^(blend|fbx|obj|psd|aep|prproj|kra|clip|unitypackage)$/],
];

const kindOf = (file, dir = false) => (dir ? 'folder' : (KINDS.find(([, re]) => re.test(path.extname(file).slice(1).toLowerCase())) || ['file'])[0]);
const human = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const cut = (text, max = OUT_MAX) => (text.length > max ? `${text.slice(0, max)}\n… (cut)` : text);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// ffmpeg: the one npm put next to her, unpacked out of the app archive when she's installed
function ffmpegPath() {
  try {
    const p = require('ffmpeg-static');
    const real = p && p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    if (real && fs.existsSync(real)) return real;
  } catch { /* not installed */ }
  return 'ffmpeg'; // one on the PATH, if any
}

function run(file, args, { timeout = 120000, binary = false } = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout, maxBuffer: 64 * 1024 * 1024, encoding: binary ? 'buffer' : 'utf8' }, (err, out, errOut) => {
      if (err && !binary && !errOut) return reject(err);
      resolve({ out, err: String(errOut || ''), failed: Boolean(err) });
    });
  });
}

/** How long a video or a song is, in seconds (from ffmpeg's own report), and whether it has pictures / sound. */
async function probe(file) {
  const { err } = await run(ffmpegPath(), ['-hide_banner', '-i', file], { timeout: 30000 }).catch((e) => ({ err: String(e.message || '') }));
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
  if (/ENOENT|not recognized|not found/i.test(err) && !m) throw new Error('ffmpeg is missing: run npm install in her folder (Start Capri.cmd does it)');
  return {
    seconds: m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0,
    video: /Stream #[^\n]*Video:/.test(err) && !/Video: (?:mjpeg|png)[^\n]*attached pic/.test(err),
    audio: /Stream #[^\n]*Audio:/.test(err),
    info: (/Stream #[^\n]*Video: ([^,\n]+)[^\n]*?(\d{2,5}x\d{2,5})/.exec(err) || []).slice(1).join(' '),
  };
}

const tmpJpg = () => path.join(os.tmpdir(), `capri-look-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`);
async function jpegOf(args) {
  const out = tmpJpg();
  try {
    await run(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-q:v', '4', out]);
    if (!fs.existsSync(out)) return null;
    return fs.readFileSync(out).toString('base64');
  } finally {
    fs.rmSync(out, { force: true });
  }
}

/** frames from all along a video in one picture: `count` of them, left to right, top to bottom. */
function framesGrid(file, seconds, count = 6) {
  const cols = count <= 4 ? 2 : 3;
  const rows = Math.ceil(count / cols);
  const every = Math.max(0.5, seconds / count);
  // a frame at the middle of each of `count` parts of the video
  return jpegOf(['-ss', String(Math.min(every / 2, Math.max(0, seconds - 0.5))), '-i', file, '-vf', `fps=1/${every.toFixed(3)},scale=426:-2,tile=${cols}x${rows}`, '-frames:v', '1']);
}

/** What is said in a video or a song: its sound, 16 kHz mono, heard by her ears a few seconds at a time. */
async function listen(file, hear, seconds) {
  if (!hear) return { note: 'what is said in it was not heard: her ears (speech model) are not downloaded' };
  const { out } = await run(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-i', file, '-t', String(LISTEN_MAX), '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'], { binary: true, timeout: 180000 });
  const buf = Buffer.isBuffer(out) ? out : Buffer.alloc(0);
  const pcm = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 2));
  const step = CHUNK * 16000;
  const parts = [];
  for (let at = 0; at < pcm.length; at += step) {
    const piece = pcm.slice(at, Math.min(pcm.length, at + step));
    let peak = 0;
    for (let i = 0; i < piece.length; i += 40) peak = Math.max(peak, Math.abs(piece[i]));
    if (peak < 600) continue; // quiet: nothing said
    const text = String(await hear(piece).catch(() => '') || '').trim();
    if (text) parts.push(`[${clock(at / 16000)}] ${text}`);
  }
  return {
    said: parts.length ? cut(parts.join('\n'), 4000) : '(nothing said, or only music)',
    ...(seconds > LISTEN_MAX && { note: `only the first ${clock(LISTEN_MAX)} listened to` }),
  };
}

/**
 * file: a full path. ctx: { question, see(base64Jpeg, prompt) -> { ok, text }, hear(pcm) -> text, readText(file) -> text,
 * nativeImage }. Returns a plain object for her brain.
 */
async function inspect(file, ctx = {}) {
  const st = fs.statSync(file);
  const kind = kindOf(file, st.isDirectory());
  const base = { ok: true, path: file, name: path.basename(file), kind, size: st.isDirectory() ? undefined : human(st.size), modified: st.mtime.toISOString().slice(0, 16).replace('T', ' ') };
  const q = String(ctx.question || '').trim();
  const look = async (image, prompt) => {
    if (!ctx.see) return { seen: null, note: 'no eyes here' };
    const r = await ctx.see(image, prompt);
    return r.ok ? { seen: r.text } : { seen: null, note: r.code === 'novision' ? 'the current brain cannot see pictures: pick one with eyes (Gemma 4) in the Mainframe' : r.error };
  };

  if (kind === 'folder') {
    const items = fs.readdirSync(file, { withFileTypes: true });
    return { ...base, items: items.length, inside: items.slice(0, 60).map((d) => (d.isDirectory() ? `${d.name}/` : d.name)) };
  }

  if (kind === 'video') {
    const p = await probe(file);
    const out = { ...base, duration: clock(p.seconds), picture: p.info || undefined };
    if (p.video && p.seconds > 0) {
      const count = p.seconds < 8 ? 4 : 6;
      const grid = await framesGrid(file, p.seconds, count);
      if (grid) {
        const prompt = `This picture is ${count} frames from a ${clock(p.seconds)} video, in time order (left to right, then the next row). ${q ? `Question: ${q}\n` : ''}Say what the video shows and what happens in it from start to end: who or what is in it (don't name real people), where, what they do, any text on screen. Plain text, a few sentences.`;
        Object.assign(out, await look(grid, prompt));
      }
    }
    if (p.audio) Object.assign(out, await listen(file, ctx.hear, p.seconds));
    return out;
  }

  if (kind === 'audio') {
    const p = await probe(file);
    return { ...base, duration: clock(p.seconds), ...(await listen(file, ctx.hear, p.seconds)) };
  }

  if (kind === 'image') {
    let image = null;
    const img = ctx.nativeImage?.createFromPath(file);
    if (img && !img.isEmpty()) {
      const small = img.getSize().width > 1280 ? img.resize({ width: 1280, quality: 'good' }) : img;
      image = small.toJPEG(82).toString('base64');
    } else {
      image = await jpegOf(['-i', file, '-vf', 'scale=1280:-2', '-frames:v', '1']).catch(() => null); // webp, heic, avif, tiff…
    }
    if (!image) return { ...base, note: 'this picture format could not be opened' };
    const prompt = `${q ? `Question about this image: ${q}\n` : ''}Describe this picture precisely: what it shows (don't name real people), any text in it word for word, colours, style (photo, screenshot, drawing, meme…).`;
    return { ...base, ...(await look(image, prompt)) };
  }

  if (kind === 'pdf') {
    try {
      const pdf = require('pdf-parse/lib/pdf-parse.js');
      const data = await pdf(fs.readFileSync(file), { max: 30 });
      return { ...base, pages: data.numpages, title: data.info?.Title || undefined, text: cut(String(data.text || '').replace(/\n{3,}/g, '\n\n').trim()) || '(no text: a scanned PDF)' };
    } catch (err) {
      return { ...base, note: `could not read the PDF (${err.message})` };
    }
  }

  if (['document', 'text', 'code', 'spreadsheet', 'svg'].includes(kind) && ctx.readText) {
    try {
      return { ...base, text: cut(String(ctx.readText(file) || '')) };
    } catch (err) {
      return { ...base, note: `could not read it (${err.message})` };
    }
  }

  if (kind === 'archive') {
    // Windows' own tar reads zip, 7z, rar, tar, iso
    const { out, failed } = await run('tar', ['-tf', file], { timeout: 60000 }).catch(() => ({ out: '', failed: true }));
    const names = String(out || '').split(/\r?\n/).filter(Boolean);
    return failed && !names.length ? { ...base, note: 'could not list what is inside' } : { ...base, files: names.length, inside: names.slice(0, 80) };
  }

  if (kind === 'program' && process.platform === 'win32' && ctx.powershell) {
    const ps = `$f = Get-Item -LiteralPath '${file.replace(/'/g, "''")}'; $v = $f.VersionInfo; $s = Get-AuthenticodeSignature -LiteralPath $f.FullName; [pscustomobject]@{ product = $v.ProductName; company = $v.CompanyName; description = $v.FileDescription; version = $v.FileVersion; signed = [string]$s.Status; signer = if ($s.SignerCertificate) { $s.SignerCertificate.Subject } else { '' } } | ConvertTo-Json -Compress`;
    const info = await ctx.powershell(ps, 20000).then((o) => JSON.parse(o || '{}')).catch(() => ({}));
    return { ...base, ...info, note: info.signed && info.signed !== 'Valid' ? 'not signed by a known publisher: careful before running it' : undefined };
  }

  return { ...base, note: 'no way to look inside this kind of file: only what it is called, its type and size' };
}

module.exports = { inspect, kindOf, probe, ffmpegPath };
