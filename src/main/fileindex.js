'use strict';

// Her own index of your files: every file in your folders (Desktop, Documents, Downloads, Pictures… OneDrive, and
// your other drives), by name, and the text inside the ones that have text (Word, PDF, Excel, PowerPoint,
// OpenDocument, txt, md, csv, rtf, code…). Built in the background once she's up (what didn't change is not read
// again), kept up to date as files change (Windows tells her), saved to her folder. find_files asks it first:
// a file is found by a word of its name or a sentence inside it, at once.

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');
const { app } = require('electron');

const WIN = process.platform === 'win32';
const MAX_FILES = 300000;
const MAX_DEPTH = 14;
const TEXT_KEEP = 8000;          // characters of a file's text kept for searching
const TEXT_FILE_MAX = 4 * 1024 ** 2; // a plain text file: its first 4 MB read
const DOC_MAX = 40 * 1024 ** 2;  // a document larger than this: by name only
const SKIP_DIR = /^(?:\..*|node_modules|appdata|\$recycle\.bin|system volume information|windows|program files.*|programdata|recovery|perflogs|msocache|steamapps|__pycache__|venv|\.venv|site-packages|obj|cache|caches|temp|tmp|onedrivetemp|config\.msi|windows\.old|\$windows\.~.*|intel|amd|nvidia|drivers)$/i;
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'log', 'ini', 'cfg', 'conf', 'json', 'xml', 'html', 'htm', 'yml', 'yaml', 'toml', 'rtf', 'tex', 'srt', 'vtt',
  'js', 'ts', 'jsx', 'tsx', 'mjs', 'cjs', 'py', 'cs', 'java', 'kt', 'cpp', 'c', 'h', 'hpp', 'go', 'rs', 'php', 'rb', 'lua', 'sql', 'sh', 'bat', 'cmd', 'ps1', 'css', 'scss', 'vue', 'svelte']);
const ZIP_DOCS = { docx: /^word\/(?:document|header\d*|footer\d*|footnotes)\.xml$/, xlsx: /^xl\/sharedStrings\.xml$/, pptx: /^ppt\/slides\/slide\d+\.xml$/, odt: /^content\.xml$/, ods: /^content\.xml$/, odp: /^content\.xml$/ };

// (v82) Memory: all the text kept for searching, together, never more than this many characters (~120 MB at the
// very most). Past it, a file is still found by its name, just not by a sentence inside it. Before, 300 000 files
// of 8000 characters each had no ceiling at all, and all of it lives in memory for as long as she runs.
const TEXT_BUDGET = 60e6;
let textChars = 0;
const recount = () => { textChars = 0; for (const f of files.values()) textChars += f[3]?.length || 0; };
function setText(entry, text) {
  textChars -= entry[3]?.length || 0;
  if (text && textChars + text.length > TEXT_BUDGET) text = null;
  entry[3] = text ?? null;
  textChars += entry[3]?.length || 0;
}

// [path, size, mtime, text | null]
let files = new Map();
let state = { ready: false, building: false, builtAt: 0, roots: [] };
let saveTimer = null;
const watchers = [];
const pending = new Set();
let pendingTimer = null;
let startPromise = null;

// portable (on a stick that goes from PC to PC): a list for each PC, or another PC's files would be found here
const store = () => path.join(app.getPath('userData'), process.env.CAPRI_PORTABLE
  ? `fileindex-${String(require('node:os').hostname() || 'pc').replace(/[^\w-]+/g, '_')}.json` : 'fileindex.json');
const ext = (p) => path.extname(p).slice(1).toLowerCase();
const tick = () => new Promise((r) => setImmediate(r));

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(store(), 'utf8'));
    if (data.v === 1) files = new Map(data.files.map((f) => [f[0], f]));
    state.builtAt = data.builtAt || 0;
    // an index saved before there was a ceiling: what's over it is found by name only from now on
    textChars = 0;
    for (const f of files.values()) {
      if (f[3] && textChars + f[3].length > TEXT_BUDGET) f[3] = null;
      textChars += f[3]?.length || 0;
    }
  } catch { /* none yet */ }
}

function save(now = false) {
  clearTimeout(saveTimer);
  // written entry by entry (the same JSON as before): one string of the whole index was hundreds of MB at once
  const write = () => {
    const tmp = `${store()}.new`;
    let fd = null;
    try {
      fd = fs.openSync(tmp, 'w');
      fs.writeSync(fd, `{"v":1,"builtAt":${Number(state.builtAt) || 0},"files":[`);
      let chunk = '';
      let first = true;
      for (const f of files.values()) {
        chunk += (first ? '' : ',') + JSON.stringify(f);
        first = false;
        if (chunk.length > 1 << 20) { fs.writeSync(fd, chunk); chunk = ''; }
      }
      fs.writeSync(fd, `${chunk}]}`);
      fs.closeSync(fd);
      fd = null;
      fs.renameSync(tmp, store());
    } catch (err) {
      console.error('[capri] could not save the file index:', err.message);
      if (fd !== null) try { fs.closeSync(fd); } catch { /* fine */ }
    }
  };
  if (now) write(); else saveTimer = setTimeout(write, 15000);
}

// --- text inside files ---------------------------------------------------------------------------------

/** The files of a .zip (docx, xlsx…) whose names match `want`, unpacked: [Buffer] */
function unzip(buf, want) {
  const out = [];
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return out;
  const count = buf.readUInt16LE(eocd + 10);
  let at = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && at + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) break;
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extra = buf.readUInt16LE(at + 30);
    const comment = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extra + comment;
    if (!want.test(name) || local + 30 > buf.length) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    try {
      if (method === 0) out.push(data);
      else if (method === 8) out.push(zlib.inflateRawSync(data, { maxOutputLength: 64 * 1024 ** 2 }));
    } catch { /* a broken part */ }
  }
  return out;
}

const fromXml = (xml) => xml.replace(/<\/(?:w:p|a:p|text:p|si|row)>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// (copied into a string of its own: V8 keeps a slice of a string as a pointer into the whole one, so 8000
// characters kept from a 4 MB log held all 4 MB in memory, for every file in the index)
const own = (s) => (s ? Buffer.from(s, 'utf8').toString('utf8') : s);
const tidy = (text) => own(String(text || '').replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, TEXT_KEEP));

let pdfParse = null;
async function textOf(file, size) {
  const e = ext(file);
  try {
    if (TEXT_EXT.has(e)) {
      const fd = fs.openSync(file, 'r');
      const buf = Buffer.alloc(Math.min(size, TEXT_FILE_MAX));
      fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      if (buf.subarray(0, 4000).includes(0) && !(buf[0] === 0xff && buf[1] === 0xfe)) return null; // binary
      let text = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8');
      if (e === 'rtf') text = text.replace(/\\'([0-9a-f]{2})/gi, (_, h) => Buffer.from([parseInt(h, 16)]).toString('latin1')).replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((+n + 65536) % 65536)).replace(/\\[a-z]+-?\d* ?|[{}]/gi, ' ');
      if (e === 'html' || e === 'htm' || e === 'xml') text = fromXml(text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' '));
      return tidy(text);
    }
    if (size > DOC_MAX) return null;
    if (ZIP_DOCS[e]) {
      const parts = unzip(fs.readFileSync(file), ZIP_DOCS[e]);
      return tidy(parts.map((b) => fromXml(b.toString('utf8'))).join('\n'));
    }
    if (e === 'pdf') {
      pdfParse = pdfParse || require('pdf-parse/lib/pdf-parse.js');
      const res = await pdfParse(fs.readFileSync(file), { max: 25 });
      return tidy(res.text);
    }
    if (e === 'doc') {
      // the old Word format: its text is in there as UTF-16, between the rest
      const buf = fs.readFileSync(file);
      const runs = buf.toString('utf16le').match(/[\p{L}\p{N}\p{P} ]{4,}/gu) || [];
      return tidy(runs.join(' '));
    }
  } catch { /* unreadable: by name only */ }
  return null;
}
const hasText = (file) => TEXT_EXT.has(ext(file)) || Boolean(ZIP_DOCS[ext(file)]) || ['pdf', 'doc'].includes(ext(file));

// --- walking your folders ------------------------------------------------------------------------------

function roots(folders = {}) {
  const home = os.homedir();
  const explicit = Array.isArray(folders.roots);
  const knownFolder = (name, envPath = '') => {
    const preferred = folders[name] || envPath;
    try { if (preferred && fs.statSync(preferred).isDirectory()) return preferred; } catch { /* use the OS default */ }
    return path.join(home, name);
  };
  const list = explicit ? folders.roots : [
    knownFolder('Desktop'), knownFolder('Documents'), knownFolder('Downloads'),
    knownFolder('Pictures'), knownFolder('Music'), knownFolder('Videos'), knownFolder('OneDrive', process.env.OneDrive),
  ];
  // Keep the search to known user folders; callers can opt into other roots explicitly.
  const uniq = [...new Set(list.map((p) => path.resolve(p)))];
  return uniq.filter((p) => !uniq.some((q) => q !== p && p.toLowerCase().startsWith(`${q.toLowerCase()}${path.sep}`)));
}

async function walk(root, seen, onFile) {
  const stack = [[root, 0]];
  let n = 0;
  while (stack.length) {
    const [dir, depth] = stack.pop();
    let entries;
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (seen.size >= MAX_FILES) return;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIP_DIR.test(ent.name) && !ent.isSymbolicLink()) stack.push([full, depth + 1]);
      } else if (ent.isFile() && !/^(?:~\$|desktop\.ini$|thumbs\.db$|ntuser)/i.test(ent.name)) {
        seen.add(full);
        await onFile(full);
      }
      if (++n % 400 === 0) await tick(); // her and her chat stay quick while it runs
    }
  }
}

async function index(file) {
  let st;
  try { st = await fs.promises.stat(file); } catch { files.delete(file); return; }
  const old = files.get(file);
  const mtime = Math.round(st.mtimeMs);
  if (old && old[1] === st.size && old[2] === mtime) return;
  textChars -= old?.[3]?.length || 0;
  files.set(file, [file, st.size, mtime, null]);
  if (hasText(file)) setText(files.get(file), await textOf(file, st.size));
}

/** Brings just one folder (and what's under it) up to date: new and changed files read, gone ones dropped. */
async function refresh(dir) {
  const root = path.resolve(String(dir || ''));
  if (!root || !fs.existsSync(root)) return { ok: false };
  const seen = new Set();
  await walk(root, seen, (file) => index(file));
  const low = `${root.toLowerCase()}${path.sep}`;
  for (const f of [...files.keys()]) if (f.toLowerCase().startsWith(low) && !seen.has(f)) files.delete(f);
  save();
  return { ok: true, files: seen.size };
}

/** Builds (or brings up to date) the whole index. folders: pcfacts' folders. */
async function build(folders = {}) {
  if (state.building) return state;
  state.building = true;
  state.roots = roots(folders);
  const started = Date.now();
  try {
    const seen = new Set();
    // names first (quick), then the text of what has text, so a file can be found by name almost at once
    const toRead = [];
    for (const root of state.roots) {
      await walk(root, seen, async (file) => {
        const old = files.get(file);
        let st;
        try { st = await fs.promises.stat(file); } catch { return; }
        const mtime = Math.round(st.mtimeMs);
        if (old && old[1] === st.size && old[2] === mtime) return;
        files.set(file, [file, st.size, mtime, null]);
        if (hasText(file)) toRead.push(file);
      });
    }
    for (const f of [...files.keys()]) if (!seen.has(f)) files.delete(f); // gone since
    recount();
    state.ready = true;
    save();
    for (const [i, file] of toRead.entries()) {
      const entry = files.get(file);
      if (entry) setText(entry, await textOf(file, entry[1]));
      if (i % 20 === 0) await tick();
    }
    state.builtAt = Date.now();
    save(true);
    console.log(`[capri] file index: ${files.size} files (${toRead.length} read for text) in ${Math.round((Date.now() - started) / 1000)} s`);
  } finally {
    state.building = false;
  }
  watch();
  return state;
}

// changes, as Windows reports them: indexed again a few seconds later
function watch() {
  if (!WIN || watchers.length) return;
  const indexFile = store().toLowerCase();
  const tempFile = `${indexFile}.new`;
  for (const root of state.roots) {
    try {
      watchers.push(fs.watch(root, { recursive: true, persistent: false }, (_type, name) => {
        if (!name || name.split(/[\\/]/).some((part) => SKIP_DIR.test(part))) return;
        const file = path.join(root, name);
        const lower = file.toLowerCase();
        if (lower === indexFile || lower === tempFile) return;
        pending.add(file);
        clearTimeout(pendingTimer);
        pendingTimer = setTimeout(flush, 4000);
      }));
    } catch { /* a drive that can't be watched */ }
  }
}

async function flush() {
  const list = [...pending];
  pending.clear();
  for (const file of list) {
    let st;
    try { st = fs.statSync(file); } catch { files.delete(file); continue; }
    if (st.isFile()) await index(file);
  }
  save();
}

// --- finding --------------------------------------------------------------------------------------------

// "е" and "ё" are one letter when you search ("отчет" finds "Отчёт"), and case doesn't matter
const fold = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
const words = (q) => fold(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// a word as a pattern that finds it in the text as it is (any case, е or ё), without a lower-case copy of every text
const pattern = (w, flags = 'iu') => new RegExp(escape(w).replace(/е/g, '[её]'), flags);

// a piece of text around `at`, cut at spaces, with "…" where it was cut
function around(text, at, len, before = 80, after = 170) {
  let s = Math.max(0, at - before);
  let e = Math.min(text.length, at + len + after);
  if (s > 0) { const sp = text.indexOf(' ', s); if (sp > 0 && sp < at) s = sp + 1; }
  if (e < text.length) { const sp = text.lastIndexOf(' ', e); if (sp > at + len) e = sp; }
  return { s, e };
}

/**
 * What a document says where your words are: up to two pieces of its text, and where each of your words is in
 * them ([start, end] pairs), so her magnifier can light them up. { snippet, marks }
 */
function excerpt(text, terms, phrase) {
  const finds = [];
  const ph = phrase.length > 3 && terms.length > 1 ? pattern(phrase).exec(text) : null;
  if (ph) finds.push({ at: ph.index, len: ph[0].length });
  for (const t of terms) {
    const m = pattern(t).exec(text);
    if (m && !finds.some((f) => m.index >= f.at - 80 && m.index <= f.at + f.len + 170)) finds.push({ at: m.index, len: m[0].length });
    if (finds.length >= 2) break;
  }
  if (!finds.length) return { snippet: '', marks: [] };
  const spans = finds.slice(0, 2).sort((a, b) => a.at - b.at).map((f) => around(text, f.at, f.len));
  let snippet = '';
  for (const [i, { s, e }] of spans.entries()) {
    snippet += `${s > 0 && (i === 0 || s > spans[i - 1].e) ? '…' : i ? ' ' : ''}${text.slice(s, e).replace(/\s+/g, ' ')}`;
    if (i === spans.length - 1 && e < text.length) snippet += '…';
  }
  snippet = snippet.replace(/ {2,}/g, ' ');
  // every one of your words in what's shown (the phrase whole when it's there)
  const marks = [];
  const all = new RegExp([ph ? phrase : null, ...terms].filter(Boolean).sort((a, b) => b.length - a.length).map((w) => escape(w).replace(/е/g, '[её]')).join('|'), 'giu');
  for (const m of snippet.matchAll(all)) if (m[0]) marks.push([m.index, m.index + m[0].length]);
  return { snippet, marks };
}

/**
 * Files by words of their name or of the text inside: [{ path, name, folder, size, time, where: 'name'|'text', snippet, marks }]
 * exts: only these extensions. A document found by its name shows its text too when your words are in it.
 */
function search(query, { exts = [], limit = 15 } = {}) {
  const terms = words(query);
  if (!terms.length && !exts.length) return [];
  const phrase = fold(query).trim().replace(/\s+/g, ' ');
  const want = new Set(exts.map((e) => e.toLowerCase().replace(/^\./, '')));
  const res = terms.map((w) => pattern(w));
  const phraseRe = phrase.length > 3 && terms.length > 1 ? pattern(phrase) : null;
  const hits = [];
  for (const [file, size, time, text] of files.values()) {
    if (want.size && !want.has(ext(file))) continue;
    const name = fold(path.basename(file));
    let score = 0;
    let where = 'name';
    if (!terms.length) score = 1;
    else if (terms.every((w) => name.includes(w))) score = 100 + (name.startsWith(terms[0]) ? 20 : 0) - name.length / 50;
    else if (text) {
      const inText = res.map((re) => re.test(text));
      if (inText.every(Boolean)) {
        where = 'text';
        score = 50 + (phraseRe && phraseRe.test(text) ? 30 : 0);
      } else if (terms.length >= 3 && terms.filter((w, i) => name.includes(w) || inText[i]).length >= Math.ceil(terms.length * 0.7)) {
        where = 'text';
        score = 20;
      }
    } else if (terms.length >= 3 && terms.filter((w) => name.includes(w)).length >= terms.length - 1) score = 30;
    if (score) hits.push({ path: file, name: path.basename(file), folder: path.dirname(file), size, time, where, text, score: score + time / 1e13 });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score, text, ...h }) => {
    // the text where your words are, only for what's shown (not for every file looked at)
    const ex = text && terms.length ? excerpt(text, terms, phrase) : { snippet: '', marks: [] };
    return { ...h, snippet: ex.snippet, marks: ex.marks };
  });
}

function status() {
  let withText = 0;
  for (const f of files.values()) if (f[3]) withText++;
  return { ready: state.ready || files.size > 0, building: state.building, files: files.size, withText, roots: state.roots, builtAt: state.builtAt };
}

/** Loaded from her folder at once (found right away), then brought up to date in the background. */
function start(folders) {
  if (startPromise) return startPromise;
  startPromise = (async () => {
    load();
    const selected = roots(folders);
    let pruned = false;
    for (const file of files.keys()) {
      const lower = file.toLowerCase();
      if (!selected.some((root) => lower === root.toLowerCase() || lower.startsWith(`${root.toLowerCase()}${path.sep}`))) {
        files.delete(file);
        pruned = true;
      }
    }
    if (pruned) { recount(); save(true); }
    if (files.size) state.ready = true;
    // walked less than six hours ago: Windows tells her of each change since she's up, no need to walk it all again
    if (files.size && Date.now() - state.builtAt < 6 * 3600e3) {
      state.roots = selected;
      watch();
      return state;
    }
    return build(folders);
  })().catch((err) => {
    console.error('[capri] file index:', err.message);
    startPromise = null;
    return state;
  });
  return startPromise;
}

module.exports = { excerpt, fold, has: (file) => files.has(file), start, build, refresh, search, status, unzip, textOf, roots };
