'use strict';

// The worker behind everything.js: holds the list of every file on the PC and answers searches, away from her
// main thread so she stays quick.
//
// Memory: only the lower-case copy of the list stays in memory (what searches look through), in blocks of
// ~16 MB. The paths as they are live in the saved file (allfiles.txt), byte for byte at the same offsets, and the
// few that a search returns are read back from it. The listing is turned into those blocks as it streams in from
// Windows, so there's never a second or third copy of millions of paths in memory at once (before: ~1.4 GB at the
// peak of a rebuild and ~0.7 GB kept for 1.5 million files; now about a quarter of that).

const { parentPort } = require('node:worker_threads');
const { spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');
const fs = require('node:fs');
const os = require('node:os');

const WIN = process.platform === 'win32';
const MAX_BYTES = 400 * 1024 ** 2; // a PC with more than that in paths: the rest isn't listed
const BLOCK = 16 * 1024 ** 2;      // the lower-case list is kept in blocks this big (a line never spans two)
const NL = 10;

let blocks = [];        // [{ low: Buffer, at: offset of its first byte in the saved file }]
let origFile = '';      // the saved list, where paths are read back as they are
let origMem = null;     // the same blocks with the paths as they are, only when the list couldn't be saved
let count = 0;
let builtAt = 0;
let building = false;

// the lower case of a path, the same number of bytes (a letter whose lower case is longer or shorter stays as is)
function lower(line) {
  let out = '';
  for (const ch of line) {
    const l = ch.toLowerCase().replace(/ё/g, 'е');
    out += Buffer.byteLength(l) === Buffer.byteLength(ch) ? l : ch;
  }
  return out;
}

/**
 * Collects a listing piece by piece: whole lines, cleaned, as UTF-8; the lower case kept in blocks, the paths as
 * they are handed to `writeOrig` (the file being written). Stops taking lines past MAX_BYTES.
 */
function collector(writeOrig, keepOrig) {
  let carry = '';
  let size = 0;
  let lines = 0;
  let full = false;
  const out = { blocks: [], orig: keepOrig ? [] : null };
  let pendLow = [];
  let pendOrig = [];
  let pendSize = 0;
  let blockAt = 0;

  const flush = () => {
    if (!pendSize) return;
    out.blocks.push({ low: Buffer.concat(pendLow, pendSize), at: blockAt });
    if (out.orig) out.orig.push(Buffer.concat(pendOrig, pendSize));
    blockAt += pendSize;
    pendLow = []; pendOrig = []; pendSize = 0;
  };

  const take = (text) => {
    if (full || !text) return;
    const kept = text.split(/\r?\n/).map((l) => l.replace(/\r$/, '')).filter((l) => l && !l.startsWith('File Not Found'));
    if (!kept.length) return;
    let joined = `${kept.join('\n')}\n`;
    let orig = Buffer.from(joined, 'utf8');
    if (size + orig.length > MAX_BYTES) {
      const room = orig.lastIndexOf(NL, MAX_BYTES - size - 1);
      if (room < 0) { full = true; return; }
      orig = orig.subarray(0, room + 1);
      joined = orig.toString('utf8');
      full = true;
    }
    // the lower case at once; line by line only if some letter changed its size (offsets must match)
    // (lower case, and ё as е: "отчет" finds "Отчёт"; both are two bytes, so the offsets still match)
    let low = Buffer.from(joined.toLowerCase().replace(/ё/g, 'е'), 'utf8');
    if (low.length !== orig.length) low = Buffer.from(joined.split('\n').map(lower).join('\n'), 'utf8');
    writeOrig(orig);
    pendLow.push(low);
    if (out.orig) pendOrig.push(orig);
    pendSize += orig.length;
    size += orig.length;
    lines += joined.split('\n').length - 1;
    if (pendSize >= BLOCK) flush();
  };

  return {
    push(str) {
      const text = carry + str;
      const cut = text.lastIndexOf('\n');
      if (cut < 0) { carry = text; return; }
      carry = text.slice(cut + 1);
      take(text.slice(0, cut));
    },
    end() {
      take(carry);
      carry = '';
      flush();
      return { ...out, count: lines, size };
    },
  };
}

// every file of a drive or folder, as fast as Windows lists them (dir /s /b, in UTF-16 so names in any language
// come through); elsewhere (tests), find. Each piece goes to `onText` as it arrives.
function list(root, onText) {
  return new Promise((resolve) => {
    let child;
    try {
      child = WIN
        // (the command line as cmd reads it: Node's own quoting of "C:\" would turn it into C:\\" and list nothing)
        ? spawn('cmd.exe', ['/u', '/d', '/s', '/c', `"dir /s /b /a-d "${root.replace(/\\$/, '')}\\""`], { windowsHide: true, windowsVerbatimArguments: true })
        : spawn('find', [root, '-type', 'f'], {});
    } catch { resolve(); return; }
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* fine */ }
    const decoder = new StringDecoder(WIN ? 'utf16le' : 'utf8');
    child.stdout.on('data', (d) => onText(decoder.write(d)));
    child.stderr?.on('data', () => {});
    child.on('error', () => resolve());
    child.on('close', () => { onText(`${decoder.end()}\n`); resolve(); });
  });
}

function install(res, file) {
  blocks = res.blocks;
  origMem = res.orig;
  origFile = file || '';
  count = res.count;
  asleep = false;
  rest();
}

// (v82) Memory: the list (100–400 MB on a full PC) is only held while it's being searched. A few minutes after the
// last search it's let go of — the saved file has all of it — and read back in at the next search (a second or two).
// Before, it stayed in memory for as long as she ran, searched or not.
const IDLE_MS = 5 * 60 * 1000;
let asleep = false;
let idleTimer = null;
function rest() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (building || !origFile || origMem || !blocks.length) return; // nothing saved to read it back from: kept
    blocks = [];
    asleep = true;
  }, IDLE_MS);
  idleTimer.unref?.();
}
function wake() {
  if (!asleep) return;
  asleep = false;
  try {
    const st = fs.statSync(origFile);
    const col = collector(() => {}, false);
    const fd = fs.openSync(origFile, 'r');
    try {
      const decoder = new StringDecoder('utf8');
      const buf = Buffer.allocUnsafe(4 * 1024 ** 2);
      let n;
      while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) col.push(decoder.write(buf.subarray(0, n)));
      col.push(`${decoder.end()}\n`);
    } finally { fs.closeSync(fd); }
    const res = col.end();
    if (res.size === st.size) { blocks = res.blocks; count = res.count; }
  } catch { /* the file is gone: the next listing brings it back */ }
}

async function build({ roots, save }) {
  if (building) return;
  building = true;
  try {
    // the paths as they are go straight to a new file, put in place of the old one once complete
    const tmp = save ? `${save}.new` : '';
    let fd = null;
    if (tmp) { try { fd = fs.openSync(tmp, 'w'); } catch { fd = null; } }
    const write = fd !== null ? (buf) => { fs.writeSync(fd, buf); } : () => {};
    const col = collector(write, fd === null);
    for (const root of roots) await list(root, (t) => col.push(t));
    const res = col.end();
    let file = '';
    if (fd !== null) {
      try {
        fs.closeSync(fd);
        fs.renameSync(tmp, save);
        file = save;
      } catch {
        // couldn't put it in place: keep the paths in memory this time
        try { res.orig = [fs.readFileSync(tmp)]; } catch { res.orig = null; }
        try { fs.rmSync(tmp, { force: true }); } catch { /* fine */ }
        if (res.orig) res.orig = splitLike(res.orig[0], res.blocks);
      }
    }
    if (file || res.orig) install(res, file);
    builtAt = Date.now();
  } finally {
    building = false;
  }
  parentPort.postMessage({ type: 'built', count, builtAt });
}

// a buffer cut at the same places as the blocks
const splitLike = (buf, bl) => bl.map((b) => buf.subarray(b.at, b.at + b.low.length));

function load(file) {
  try {
    const st = fs.statSync(file);
    const col = collector(() => {}, false);
    const fd = fs.openSync(file, 'r');
    try {
      const decoder = new StringDecoder('utf8');
      const buf = Buffer.allocUnsafe(4 * 1024 ** 2);
      let n;
      while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) col.push(decoder.write(buf.subarray(0, n)));
      col.push(`${decoder.end()}\n`);
    } finally { fs.closeSync(fd); }
    const res = col.end();
    // the saved list was written by build() in this same form: its offsets are the blocks' offsets
    if (res.size === st.size) install(res, file);
    else {
      // written by an older version (lines kept as they were): rewrite it in this form, then use it
      const tmp = `${file}.new`;
      const fd2 = fs.openSync(tmp, 'w');
      const again = collector((b) => fs.writeSync(fd2, b), false);
      again.push(fs.readFileSync(file, 'utf8'));
      again.push('\n');
      const res2 = again.end();
      fs.closeSync(fd2);
      fs.renameSync(tmp, file);
      install(res2, file);
    }
    builtAt = st.mtimeMs;
  } catch { /* none yet */ }
  parentPort.postMessage({ type: 'loaded', count, builtAt });
}

/** The paths as they are, for these [blockIndex, start, end] spans. */
function originals(spans) {
  if (origMem) return spans.map(([b, s, e]) => origMem[b].toString('utf8', s, e));
  let fd;
  try { fd = fs.openSync(origFile, 'r'); } catch { return spans.map(([b, s, e]) => blocks[b].low.toString('utf8', s, e)); }
  try {
    return spans.map(([b, s, e]) => {
      const buf = Buffer.allocUnsafe(e - s);
      fs.readSync(fd, buf, 0, e - s, blocks[b].at + s);
      return buf.toString('utf8');
    });
  } finally { fs.closeSync(fd); }
}

/**
 * Paths whose file name has every word of the query (or, with a "\" or "/" in it, whose whole path has),
 * best first: the name starting with it, a program (.exe), a short path. Like Everything.
 */
function search({ query, limit = 30, exts = [], under = '', dirs = false }) {
  const scope = String(under || '').toLowerCase().replace(/ё/g, 'е');
  const q = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
  const inPath = /[\\/]/.test(q);
  const terms = q.split(/\s+/).filter(Boolean).map((t) => (WIN ? t.replace(/\//g, '\\') : t));
  if (!terms.length || !blocks.length) return [];
  // the longest word is the rarest: looked up in the buffer, the others checked on the line
  const first = [...terms].sort((a, b) => b.length - a.length)[0];
  const needle = Buffer.from(first, 'utf8');
  const want = new Set(exts.map((e) => `.${String(e).toLowerCase().replace(/^\./, '')}`));
  const hits = [];
  const seenDirs = new Set();
  let looked = 0;
  for (let b = 0; b < blocks.length && hits.length < 4000 && looked < 300000; b++) {
    const low = blocks[b].low;
    let at = 0;
    while (hits.length < 4000 && looked < 300000) {
      const i = low.indexOf(needle, at);
      if (i < 0) break;
      const start = low.lastIndexOf(NL, i) + 1;
      let end = low.indexOf(NL, i);
      if (end < 0) end = low.length;
      at = end + 1;
      const line = low.toString('utf8', start, end);
      if (scope && !line.startsWith(scope)) continue; // a tab: only what's on the Desktop, on D:…
      looked++;
      const slash = line.lastIndexOf('\\') >= 0 ? line.lastIndexOf('\\') : line.lastIndexOf('/');
      const name = line.slice(slash + 1);
      // folders asked for ("найди папку проекты"): the deepest folder on the file's path whose name has the words
      if (dirs) {
        const sep = line.includes('\\') ? '\\' : '/';
        const parts = line.slice(0, Math.max(0, slash)).split(sep);
        let k = parts.length;
        while (k > 0 && !terms.every((t) => parts[k - 1].includes(t))) k--;
        if (!k) continue;
        const dir = parts.slice(0, k).join(sep);
        if (seenDirs.has(dir)) continue;
        seenDirs.add(dir);
        const seg = parts[k - 1];
        let score = (seg === q ? 100 : seg.startsWith(terms[0]) ? 50 : 0) - dir.length / 20;
        if (/[\\/](?:windows|program files|programdata|appdata|\$recycle\.bin|node_modules|\.git)(?:[\\/]|$)/.test(dir)) score -= 40;
        hits.push({ b, start, end: start + Buffer.byteLength(dir, 'utf8'), score });
        continue;
      }
      const hay = inPath ? line : name;
      if (!terms.every((t) => hay.includes(t))) continue;
      if (want.size && !want.has(name.slice(name.lastIndexOf('.')))) continue;
      let score = 0;
      if (name === q || name.replace(/\.[^.]+$/, '') === q) score += 100;
      else if (name.startsWith(terms[0])) score += 50;
      if (/\.(exe|lnk)$/.test(name)) score += 25;
      if (/\\(?:windows\\winsxs|windows\\servicing|\$recycle\.bin|appdata\\local\\temp|node_modules|\.git)\\/.test(line)) score -= 40;
      score -= line.length / 20;
      hits.push({ b, start, end, score });
    }
  }
  hits.sort((x, y) => y.score - x.score);
  return originals(hits.slice(0, limit).map((h) => [h.b, h.start, h.end]));
}

parentPort.on('message', (msg) => {
  if (msg.type === 'build') build(msg).catch(() => { building = false; });
  else if (msg.type === 'load') load(msg.file);
  else if (msg.type === 'search') {
    wake();
    parentPort.postMessage({ type: 'found', id: msg.id, paths: search(msg) });
    rest();
  }
  else if (msg.type === 'status') parentPort.postMessage({ type: 'status', id: msg.id, count, builtAt, building });
});
