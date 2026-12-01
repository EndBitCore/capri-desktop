'use strict';

// Her eye on your Downloads and your Desktop: a download that just finished ("скачался setup.exe"), a new file on the
// Desktop, files deleted from there. She reacts to it like to the rest of your PC (pc.js): a line in her own words,
// and for a download, buttons to open it or show it.
//
// A download in progress (.crdownload, .part, .tmp…) is not a file yet: she waits for its final name and for its size
// to stop growing. A file renamed is not "deleted + new". What she does herself (her tools) is not news to her.

const fs = require('node:fs');
const path = require('node:path');

const PARTIAL = /\.(?:crdownload|part|partial|download|opdownload|tmp|temp|!ut|aria2|downloading|filepart)$|^~\$|^\.~lock|^desktop\.ini$|^thumbs\.db$|^\.ds_store$/i;
const SETTLE_MS = 2500;      // events gathered this long before deciding what happened
const STABLE_MS = 1500;      // a new file's size must hold still this long
const EVERY_MS = 12000;      // one reaction at most this often (the rest gathered into the next one)

let watchers = [];
let known = new Map();       // folder -> Set of names there
let pending = new Map();     // folder -> Set of names that changed
let timer = null;
let quietUntil = 0;
let lastSaid = 0;
let queued = [];
let send = null;

const kindOf = (name) => {
  const e = path.extname(name).slice(1).toLowerCase();
  if (/^(?:exe|msi|msix|appx|bat|cmd|ps1|scr|com)$/.test(e)) return 'program';
  if (/^(?:zip|rar|7z|tar|gz|bz2|xz|iso)$/.test(e)) return 'archive';
  if (/^(?:jpe?g|png|gif|webp|bmp|heic|avif|svg)$/.test(e)) return 'picture';
  if (/^(?:mp4|mkv|avi|mov|webm|wmv)$/.test(e)) return 'video';
  if (/^(?:mp3|flac|wav|ogg|m4a|aac|opus)$/.test(e)) return 'music';
  if (/^(?:pdf|docx?|xlsx?|pptx?|odt|ods|txt|rtf|md|csv|epub)$/.test(e)) return 'document';
  if (/^(?:torrent)$/.test(e)) return 'torrent';
  if (/^(?:lnk|url)$/.test(e)) return 'shortcut';
  return 'file';
};
const human = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${Math.round(b / 1048576)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const names = (dir) => {
  try { return new Set(fs.readdirSync(dir).filter((n) => !PARTIAL.test(n))); } catch { return new Set(); }
};
const sizeOf = (p) => {
  try { const st = fs.statSync(p); return st.isFile() ? st.size : st.isDirectory() ? -1 : null; } catch { return null; }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What changed in a folder since she last looked: { added: [names], removed: [names] }, renames left out. */
function diff(before, after) {
  const added = [...after].filter((n) => !before.has(n));
  const removed = [...before].filter((n) => !after.has(n));
  // one name gone and one come at the same moment, same kind of file: a rename, not news
  if (added.length === 1 && removed.length === 1 && path.extname(added[0]).toLowerCase() === path.extname(removed[0]).toLowerCase()) return { added: [], removed: [] };
  return { added, removed };
}

async function settle() {
  timer = null;
  const changed = pending;
  pending = new Map();
  for (const [dir, where] of changed) {
    const before = known.get(dir) || new Set();
    const after = names(dir);
    const { added, removed } = diff(before, after);
    known.set(dir, after);
    if (Date.now() < quietUntil) continue; // her own doing
    // a new file: only once its size holds still (a copy or a download still being written isn't done)
    const ready = [];
    for (const name of added.slice(0, 20)) {
      const p = path.join(dir, name);
      const a = sizeOf(p);
      if (a === null) continue;
      if (a >= 0) {
        await wait(STABLE_MS);
        const b = sizeOf(p);
        if (b === null) continue;
        if (b !== a) {
          // still being written: looked at again in a moment (as new: it's not counted as known yet)
          known.get(dir)?.delete(name);
          if (!pending.has(dir)) pending.set(dir, where);
          schedule();
          continue;
        }
      }
      ready.push({ name, path: p, size: a >= 0 ? human(sizeOf(p) || a) : '', kind: a < 0 ? 'folder' : kindOf(name) });
    }
    if (ready.length) queued.push({ type: 'new', where, files: ready });
    if (removed.length) queued.push({ type: 'gone', where, files: removed.slice(0, 20).map((name) => ({ name, kind: kindOf(name) })), count: removed.length });
  }
  flushQueue();
}

function flushQueue() {
  if (!queued.length || !send) return;
  const now = Date.now();
  if (now - lastSaid < EVERY_MS) {
    setTimeout(flushQueue, EVERY_MS - (now - lastSaid) + 50).unref?.();
    return;
  }
  // the news since the last line: the new files first (a finished download matters more), merged by kind
  const news = queued.find((q) => q.type === 'new') || queued[0];
  const same = queued.filter((q) => q.type === news.type && q.where === news.where);
  queued = queued.filter((q) => !same.includes(q));
  const files = same.flatMap((q) => q.files);
  const count = same.reduce((n, q) => n + (q.count || q.files.length), 0);
  lastSaid = now;
  try { send({ type: news.type, where: news.where, files: files.slice(0, 8), count }); } catch { /* her window is gone */ }
  if (queued.length) setTimeout(flushQueue, EVERY_MS + 50).unref?.();
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => { settle().catch(() => {}); }, SETTLE_MS);
  timer.unref?.();
}

/** Starts watching: folders { downloads, desktop }, onEvent({ type: 'new'|'gone', where, files, count }). */
function start(folders, onEvent) {
  stop();
  send = onEvent;
  for (const [where, dir] of Object.entries(folders)) {
    if (!dir || !fs.existsSync(dir) || known.has(dir)) continue;
    known.set(dir, names(dir));
    try {
      const w = fs.watch(dir, { persistent: false }, (_type, name) => {
        if (name && PARTIAL.test(String(name)) && fs.existsSync(path.join(dir, String(name)))) return; // still downloading
        if (!pending.has(dir)) pending.set(dir, where);
        schedule();
      });
      w.on('error', () => {});
      watchers.push(w);
    } catch { /* a folder that can't be watched */ }
  }
}

function stop() {
  for (const w of watchers) { try { w.close(); } catch { /* fine */ } }
  watchers = [];
  known = new Map();
  pending = new Map();
  queued = [];
  clearTimeout(timer);
  timer = null;
}

/** Her own work on files (her tools, her magnifier): not news, for `ms`. */
const quiet = (ms = 10000) => { quietUntil = Math.max(quietUntil, Date.now() + ms); };

/** In English, for her brain to react to in her own words. */
function describe(ev) {
  const place = ev.where === 'downloads' ? 'the Downloads folder' : 'the Desktop';
  const list = ev.files.slice(0, 3).map((f) => `"${f.name.length > 28 ? `${f.name.slice(0, 25)}…` : f.name}"${f.size ? ` (${f.kind}, ${f.size})` : ` (${f.kind})`}`).join(', ');
  const more = ev.count > 3 ? ` and ${ev.count - 3} more` : '';
  if (ev.type === 'new') {
    return ev.where === 'downloads'
      ? `A download just finished: ${list}${more} landed in ${place}.${ev.files[0]?.kind === 'program' ? ' It is a program (an installer?): you may tease about running unknown programs.' : ''}`
      : `A new file appeared on ${place}: ${list}${more}.`;
  }
  return `The user just deleted ${ev.count === 1 ? 'a file' : `${ev.count} files`} from ${place}: ${list}${more}.`;
}

module.exports = { start, stop, quiet, describe, diff, kindOf, PARTIAL };
