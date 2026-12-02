'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

// Snapshots are bounded working memory; the append-only archive keeps every turn.
function createMemoryStore({ dir, legacy = () => null }) {
  let loadedDir, state, revision = 0, known = new Map();
  let searchIndex = null;
  const threadHashes = new Map();
  const indexRecord = m => ({ ...m, content: m.content.slice(0, 1800) });
  const json = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  const key = m => m.id || (m.t ? `${m.t}:${m.role}` : createHash('sha256').update(`${m.role}:${m.content}`).digest('hex'));
  const payload = m => { const { id, savedAt, seq, ...message } = m; return message; };
  function atomic(file, data) {
    const tmp = `${file}.${process.pid}.tmp`;
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(data)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (json(file)) fs.copyFileSync(file, `${file}.bak`);
    fs.renameSync(tmp, file);
  }
  function snapshot(data) {
    const folder = path.join(dir(), 'threads');
    const threads = data.threads?.map(thread => {
      fs.mkdirSync(folder, { recursive: true });
      const name = createHash('sha256').update(String(thread.id)).digest('hex') + '.json';
      const history = thread.history || [];
      const digest = sig(JSON.stringify(history));
      if (threadHashes.get(thread.id) !== digest) {
        atomic(path.join(folder, name), { history });
        threadHashes.set(thread.id, digest);
      }
      const { history: omitted, ...metadata } = thread;
      return { ...metadata, historyFile: name };
    });
    if (!threads) return data;
    const { history, ...snapshotData } = data;
    return { ...snapshotData, threads };
  }
  // (v82) Memory: the archive grows for as long as she's used, so it is never held whole. `known` keeps a short
  // fingerprint of each archived turn (it kept the full text of every message ever said, for as long as she ran),
  // and looking something up goes through the archive a day at a time, keeping only what matched.
  const sig = text => createHash('sha1').update(text).digest('base64');
  function eachRecord(fn) {
    const folder = path.join(dir(), 'conversations');
    if (!fs.existsSync(folder)) return;
    for (const name of fs.readdirSync(folder).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort()) {
      for (const line of fs.readFileSync(path.join(folder, name), 'utf8').split('\n')) {
        try { const m = JSON.parse(line); if (['user', 'assistant'].includes(m.role) && typeof m.content === 'string') fn(m); } catch { /* a torn last append */ }
      }
    }
  }
  function records() {
    const result = new Map();
    eachRecord(m => result.set(m.id || key(m), m));
    return [...result.values()].sort((a, b) => (a.t || 0) - (b.t || 0));
  }
  function archive(history) {
    const folder = path.join(dir(), 'conversations');
    fs.mkdirSync(folder, { recursive: true });
    const lines = [];
    for (const m of history || []) {
      if (!['user', 'assistant'].includes(m?.role) || typeof m.content !== 'string') continue;
      const id = key(m), content = JSON.stringify(payload(m));
      if (known.get(id) === sig(content)) continue;
      lines.push(JSON.stringify({ ...payload(m), id, savedAt: Date.now(), seq: ++revision }));
    }
    if (lines.length) {
      const file = path.join(folder, `${new Date().toISOString().slice(0, 10)}.jsonl`);
      const fd = fs.openSync(file, 'a+');
      try {
        const size = fs.fstatSync(fd).size;
        if (size) {
          const last = Buffer.alloc(1);
          fs.readSync(fd, last, 0, 1, size - 1);
          if (last[0] !== 10) fs.writeFileSync(fd, '\n');
        }
        fs.writeFileSync(fd, `${lines.join('\n')}\n`); fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      for (const m of history) if (m?.role && typeof m.content === 'string') known.set(key(m), sig(JSON.stringify(payload(m))));
      if (searchIndex) for (const line of lines) { const m = JSON.parse(line); searchIndex.set(m.id, indexRecord(m)); }
    }
  }
  function read() {
    if (state && loadedDir === dir()) return state;
    loadedDir = dir(); known = new Map(); revision = 0; searchIndex = null;
    fs.mkdirSync(loadedDir, { recursive: true });
    const file = path.join(loadedDir, 'memory.json');
    const old = legacy();
    const primary = json(file);
    const snapshotRevision = primary?._archiveSeq;
    state = primary || json(`${file}.bak`) || (old && (json(old) || json(`${old}.bak`))) || {};
    for (const thread of state.threads || []) {
      if (thread.historyFile && /^[a-f0-9]{64}\.json$/.test(thread.historyFile)) {
        const source = path.join(loadedDir, 'threads', thread.historyFile);
        thread.history = (json(source) || json(`${source}.bak`))?.history || [];
      }
    }
    // one pass over the archive: fingerprints for all of it, and only what this start needs kept (the last 200
    // turns when the snapshot is gone, the turns written after it otherwise)
    const needAll = !primary || !Array.isArray(state.history);
    const since = Number.isFinite(primary?._archiveSeq) ? primary._archiveSeq : Infinity;
    const kept = new Map();
    let any = false;
    eachRecord(m => {
      const { id: rid, savedAt, seq, ...original } = m;
      const id = rid || key(m);
      any = true;
      revision = Math.max(revision, seq || 0);
      known.set(id, sig(JSON.stringify(original)));
      if (needAll || (seq || 0) > since) { kept.delete(id); kept.set(id, m); }
    });
    const all = [...kept.values()].sort((a, b) => (a.t || 0) - (b.t || 0));
    if ((!primary && any) || !Array.isArray(state.history)) state.history = all.slice(-200);
    else if (Number.isFinite(primary?._archiveSeq)) {
      // The journal is fsynced first: replay turns that landed just before a crash
      // even if the old snapshot itself is still valid JSON.
      const pending = all.filter(m => (m.seq || 0) > primary._archiveSeq);
      if (pending.length) {
        const merged = new Map(state.history.map(m => [key(m), m]));
        for (const m of pending) { const { savedAt, seq, ...message } = m; merged.set(m.id, message); }
        state.history = [...merged.values()].slice(-200);
      }
    }
    archive(state.history);
    state._archiveSeq = revision;
    if (!primary || snapshotRevision !== revision) atomic(file, snapshot(state));
    return state;
  }
  function save(patch) {
    const next = { ...read(), ...patch };
    if (Array.isArray(patch.history)) archive(patch.history);
    next._archiveSeq = revision;
    atomic(path.join(dir(), 'memory.json'), snapshot(next));
    state = next;
    return state;
  }
  function recall(query, { limit = 12, exclude = [], excludeMessages = [], excludeThreads = [], recent = false } = {}) {
    read();
    const words = [...new Set(String(query).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])]
      .filter(w => !/^(это|как|что|для|мне|тебя|сейчас|просто|the|and|you|this|that)$/.test(w))
      .map(w => w.slice(0, Math.max(3, w.length - 2)));
    if (!words.length) return [];
    const skip = new Set(exclude.map(m => m.content));
    const skipIds = new Set(excludeMessages.map(key));
    const skipThreads = new Set(excludeThreads);
    const facts = (state.facts || []).filter(x => typeof x === 'string').map(content => ({ role: 'user', content, t: 0 }));
    const score = content => { const low = content.toLowerCase(); return words.reduce((s, w) => s + Number(low.includes(w)), 0); };
    const hits = new Map(); // id -> { m, score }: the latest version of a turn decides whether it matches
    if (!searchIndex) { searchIndex = new Map(); eachRecord(m => searchIndex.set(m.id || key(m), indexRecord(m))); }
    if (recent) {
      const history = [...searchIndex.values()].filter(m => !skipIds.has(m.id || key(m)) && !skipThreads.has(m.threadId) && ['user', 'assistant'].includes(m.role)).sort((a, b) => (b.t || 0) - (a.t || 0));
      const lastUser = history.find(m => m.role === 'user');
      const threadId = lastUser?.threadId;
      const sameThread = threadId ? history.filter(m => m.threadId === threadId) : history;
      return sameThread.slice(0, 8).reverse().map(m => `${m.role === 'user' ? 'User' : 'Capri'}: ${m.content.slice(0, 1600)}`);
    }
    searchIndex.forEach(m => {
      const id = m.id || key(m);
      // Capri's own older guesses are not evidence about the user. Keep explicit
      // completed actions, which carry a did marker, and the user's source turns.
      const trusted = m.role === 'user' || (m.role === 'assistant' && /\[\[did:/.test(m.content));
      const sc = !trusted || skip.has(m.content) || skipIds.has(id) || skipThreads.has(m.threadId) ? 0 : score(m.content);
      if (sc > 0) hits.set(id, { m, score: sc }); else hits.delete(id);
    });
    const records = [...searchIndex.values()].sort((a, b) => (a.t || 0) - (b.t || 0));
    const selected = [...hits.values()].sort((a, b) => b.score - a.score || (b.m.t || 0) - (a.m.t || 0)).slice(0, limit);
    const found = new Map();
    for (const { m } of selected) {
      found.set(m.id || key(m), m);
      if (m.role !== 'user') continue;
      const index = records.indexOf(m);
      for (let i = index + 1; i < records.length && records[i].role !== 'user'; i++) {
        const reply = records[i];
        if (reply.role === 'assistant' && (!m.threadId || reply.threadId === m.threadId)) found.set(reply.id || key(reply), reply);
      }
    }
    for (const m of facts) { const sc = skip.has(m.content) ? 0 : score(m.content); if (sc > 0) found.set(key(m), m); }
    return [...found.values()].sort((a, b) => (a.t || 0) - (b.t || 0))
      .map(m => `${m.role === 'user' ? 'User' : 'Capri'}: ${m.content.slice(0, 1600)}`);
  }
  function forget(messages) {
    read();
    const identity = m => `${m.t || ''}:${m.role}:${m.content}`;
    const removed = new Set(messages.map(identity));
    const folder = path.join(dir(), 'conversations');
    if (fs.existsSync(folder)) for (const name of fs.readdirSync(folder).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f))) {
      const file = path.join(folder, name);
      const lines = fs.readFileSync(file, 'utf8').split('\n').filter(line => {
        try { const m = JSON.parse(line); return !removed.has(identity(m)); } catch { return false; }
      });
      fs.writeFileSync(file, lines.length ? lines.join('\n') + '\n' : '');
    }
    known.clear();
    searchIndex = null;
  }
  return { read, save, recall, records, forget, dir };
}
module.exports = { createMemoryStore };
