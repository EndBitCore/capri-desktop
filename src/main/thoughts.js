'use strict';

// Her log of what she thinks and does: your message, how she took it (a plain command done at once, or her
// brain), what her brain said to itself between tools, each tool and what it gave, when she was told off
// (refused, wrong language, a call written as text), her answer, errors. Shown live in her Mainframe (the Log
// tab) and kept as one JSONL stream per day (14 days). Conversation history lives in SQLite.

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const memory = require('./memory');
const RECENT = 400;
const RETENTION_DAYS = 14;
const TALK_MAX = 12000; // characters of one message kept for the Chat tab
const KINDS = new Set(['you', 'plan', 'think', 'tool', 'result', 'note', 'say', 'error']);

let recent = [];
const listeners = new Set();

let migratedDir;
const dir = () => {
  const target = path.join(memory.dir(), 'thoughts');
  if (target !== migratedDir) {
    fs.mkdirSync(target, { recursive: true });
    const old = path.join(app.getPath('userData'), 'thoughts');
    if (old !== target && fs.existsSync(old)) for (const file of fs.readdirSync(old)) {
      if (/^\d{4}-\d\d-\d\d\.(txt|jsonl)$/.test(file) && !fs.existsSync(path.join(target, file))) fs.copyFileSync(path.join(old, file), path.join(target, file));
    }
    migratedDir = target;
  }
  return target;
};
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const one = (text, max = 600) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// --- her thinking right now (one answer at a time): the steps so far and what her brain is writing, live ---
let live = null;
const liveListeners = new Set();
let liveTimer = null;
function emitLive(now = false) {
  const send = () => {
    liveTimer = null;
    const snap = live && { since: live.since, steps: live.steps.slice(-12), text: live.text.slice(-1500) };
    for (const fn of liveListeners) { try { fn(snap); } catch { /* a closed window */ } }
  };
  if (now) { clearTimeout(liveTimer); send(); } else if (!liveTimer) liveTimer = setTimeout(send, 90);
}
/** She starts thinking about a message. */
function liveStart() {
  live = { since: Date.now(), steps: [], text: '', fullText: '' };
  emitLive(true);
}
/** What her brain is writing, piece by piece (tool calls included: that's what she thinks). */
function liveText(piece) {
  if (!live) return;
  live.fullText += piece;
  live.text = (live.text + piece).slice(-6000);
  emitLive();
}
/** Done thinking. */
function liveEnd() {
  if (!live) return;
  if (live.fullText) add('think', live.fullText);
  live = null;
  emitLive(true);
}
function onLive(fn) {
  liveListeners.add(fn);
  return () => liveListeners.delete(fn);
}
const liveNow = () => live && { since: live.since, steps: live.steps.slice(-12), text: live.text.slice(-1500) };

/** A line in her log: add('tool', 'open_app {"name":"cmd"}') */
function add(kind, text) {
  const k = KINDS.has(kind) ? kind : 'note';
  // (v49) her hidden tags ([[feel: calm]], [[did: …]]) never in her log: it is what the Chat tab shows
  const line = one(k === 'say' ? String(text || '').replace(/\s*\[\[[^\]]*(?:\]\]|$)\s*/g, ' ') : text, k === 'think' || k === 'say' ? 1200 : 600);
  if (!line) return;
  const now = new Date();
  // (v82) what you said and what she answered are kept whole here, with their line breaks: her Chat tab shows them as
  // written (a list, a block of code). They were cut to one line of 1200 characters, so a long answer lost its end and
  // its shape there. Her steps stay one short line each.
  const talk = k === 'say' || k === 'you';
  const whole = talk ? String(k === 'say' ? String(text || '').replace(/[ \t]*\[\[[^\]]*(?:\]\]|$)[ \t]*/g, ' ') : text ?? '').replace(/[ \t]+\n/g, '\n').trim().slice(0, TALK_MAX) : line;
  const entry = { t: now.getTime(), kind: k, text: whole || line };
  recent = [...recent, entry].slice(-RECENT);
  // a step of what she's thinking right now (what her brain writes is shown live, not again as a step)
  if (live && k !== 'you' && k !== 'think') {
    live.steps.push(entry);
    if (k === 'tool' || k === 'note') live.text += '\n';
    emitLive(true);
  }
  for (const fn of listeners) { try { fn(entry); } catch { /* a closed window */ } }
  try {
    fs.mkdirSync(dir(), { recursive: true });
    const full = String(text ?? '');
    fs.appendFileSync(path.join(dir(), `${day(now)}.jsonl`), JSON.stringify({ ...entry, text: full }) + '\n');
  } catch { /* the log is a nicety */ }
}

/** Today's lines (from the file, so they're there after a restart too): [{ t, kind, text }] */
function today() {
  if (recent.length) return recent;
  try {
    // (v82) from the log that has each line whole (.jsonl), so what was said keeps its shape after a restart too
    const d = new Date();
    const whole = path.join(dir(), `${day(d)}.jsonl`);
    if (fs.existsSync(whole)) {
      let since = 0; // "Clear" was pressed today: only what came after it
      try { since = Number(fs.readFileSync(path.join(dir(), `${day(d)}.cleared`), 'utf8')) || 0; } catch { /* never cleared */ }
      recent = fs.readFileSync(whole, 'utf8').split('\n').slice(-RECENT - 1).map((l) => {
        try {
          const e = JSON.parse(l);
          if (!e || !KINDS.has(e.kind) || !Number.isFinite(e.t) || e.t <= since) return null;
          const talk = e.kind === 'say' || e.kind === 'you';
          const text = talk ? String(e.text ?? '').trim().slice(0, TALK_MAX) : one(e.text, e.kind === 'think' ? 1200 : 600);
          return text ? { t: e.t, kind: e.kind, text } : null;
        } catch { return null; }
      }).filter(Boolean).slice(-RECENT);
      return recent;
    }
    recent = readLegacyText(path.join(dir(), `${day(d)}.txt`), day(d)).slice(-RECENT);
  } catch { /* nothing yet today */ }
  return recent;
}

// --- remembering what was said (her memory across chats and days, read from this log) ---------------------

// the lines of the last `days` days, oldest first: [{ day, time, kind, text }]
function lines(days = 14, kinds = ['you', 'say']) {
  const out = [];
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(Date.now() - d * 864e5);
    const dateKey = day(date), file = path.join(dir(), `${dateKey}.jsonl`);
    try {
      for (const raw of fs.readFileSync(file, 'utf8').split('\n')) try {
        const entry = JSON.parse(raw);
        if (Number.isFinite(entry.t) && kinds.includes(entry.kind) && entry.t > clearedAt(dateKey))
          out.push({ day: dateKey, time: new Date(entry.t).toTimeString().slice(0, 5), kind: entry.kind, text: String(entry.text || '').replace(/\s+/g, ' ').trim() });
      } catch { /* ignore a partial final line */ }
    } catch { out.push(...readLegacyText(path.join(dir(), `${dateKey}.txt`), dateKey).filter(e => kinds.includes(e.kind))); }
  }
  return out;
}
const said = (l) => `${l.day} ${l.time} ${l.kind === 'you' ? 'User' : 'You'}: ${l.text}`;

/** What was said about `query` (its words) in the last `days` days, with what came right before and after. */
function recall(query = '', days = 14) {
  const archived = memory.recall(query, { limit: 20 });
  if (archived.length) return archived;
  const all = lines(Math.min(36500, Math.max(1, days)));
  const words = String(query).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(3, w.length - 2))); // word stems: "договора" finds "договор"
  if (!words.length) return all.slice(-30).map(said);
  const keep = new Set();
  all.forEach((l, i) => { if (words.some((w) => l.text.toLowerCase().includes(w))) for (let j = i - 1; j <= i + 1; j++) if (all[j]) keep.add(j); });
  return [...keep].sort((a, b) => a - b).slice(-40).map((i) => said(all[i]));
}

/** The last things said (today and yesterday), for her to pick up where you left off. */
function lastTalk(n = 12) {
  return lines(2).slice(-n).map(said);
}

function onAdd(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function clear() {
  recent = [];
  // Keep the JSONL audit trail, but hide earlier entries from today's view and recall.
  try { fs.writeFileSync(path.join(dir(), `${day()}.cleared`), String(Date.now())); } catch { /* fine */ }
}

/** Remove only the spoken turns belonging to a forgotten conversation. */
function forgetConversation(history = []) {
  const targets = history.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map(m => ({ kind: m.role === 'user' ? 'you' : 'say', text: String(m.content).replace(/\s*\[\[[^\]]*(?:\]\]|$)\s*/g, ' ').trim().slice(0, TALK_MAX), t: Number(m.t) || 0 }));
  if (!targets.length) return 0;
  const recentTargets = targets.slice();
  const matches = (entry, target) => entry.kind === target.kind && entry.text === target.text && (!target.t || Math.abs(entry.t - target.t) < 24 * 60 * 60e3);
  let removed = 0;
  for (const file of fs.readdirSync(dir()).filter(name => /^\d{4}-\d\d-\d\d\.jsonl$/.test(name))) {
    const fullPath = path.join(dir(), file);
    const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
    const kept = lines.filter(line => {
      if (!line) return true;
      let entry;
      try { entry = JSON.parse(line); } catch { return true; }
      const index = targets.findIndex(target => matches(entry, target));
      if (index < 0) return true;
      targets.splice(index, 1);
      removed++;
      return false;
    });
    if (kept.length !== lines.length) fs.writeFileSync(fullPath, kept.join('\n'));
  }
  recent = recent.filter(entry => !recentTargets.some(target => matches(entry, target)));
  return removed;
}

function clearedAt(dateKey) {
  try { return Number(fs.readFileSync(path.join(dir(), `${dateKey}.cleared`), 'utf8')) || 0; } catch { return 0; }
}
function readLegacyText(file, dateKey) {
  try { return fs.readFileSync(file, 'utf8').split('\n').map(line => {
    const m = /^\[(\d\d):(\d\d):(\d\d)\] ([A-Z]+): (.*)$/.exec(line);
    if (!m) return null;
    const date = new Date(`${dateKey}T12:00:00`), t = new Date(date.getFullYear(), date.getMonth(), date.getDate(), +m[1], +m[2], +m[3]).getTime();
    return t > clearedAt(dateKey) ? { t, kind: m[4].toLowerCase(), text: m[5] } : null;
  }).filter(Boolean); } catch { return []; }
}
function tidy() {
  const cutoff = new Date(); cutoff.setHours(0, 0, 0, 0); cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);
  for (const file of fs.readdirSync(dir())) {
    const match = /^(\d{4}-\d\d-\d\d)\.(?:jsonl|txt|cleared)$/.exec(file);
    if (match && new Date(`${match[1]}T00:00:00`) < cutoff) fs.rmSync(path.join(dir(), file), { force: true });
    else if (file.endsWith('.txt') && fs.existsSync(path.join(dir(), `${file.slice(0, -4)}.jsonl`))) fs.rmSync(path.join(dir(), file), { force: true });
  }
}

module.exports = { recall, lastTalk, liveStart, liveText, liveEnd, onLive, liveNow, add, today, onAdd, clear, forgetConversation, tidy, dir, file: () => path.join(dir(), `${day()}.jsonl`) };
