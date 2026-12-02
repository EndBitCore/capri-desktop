'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { StringDecoder } = require('node:string_decoder');
const { DatabaseSync } = require('node:sqlite');

// SQLite keeps the searchable archive on disk; only the active conversation is kept in working memory.
function createMemoryStore({ dir, legacy = () => null }) {
  let loadedDir, stateDir, state, db, dbReady = false, revision = 0;
  const known = new Map();
  const boundThreads = new Map();
  const rememberBound = (id, threadId) => {
    boundThreads.delete(id);
    boundThreads.set(id, threadId);
    if (boundThreads.size > 1000) boundThreads.delete(boundThreads.keys().next().value);
  };
  const sig = value => createHash('sha1').update(value).digest('base64');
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
  function eachJsonLine(file, fn) {
    const fd = fs.openSync(file, 'r');
    const buffer = Buffer.allocUnsafe(64 * 1024);
    const decoder = new StringDecoder('utf8');
    let pending = '';
    try {
      for (let size; (size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0;) {
        const parts = (pending + decoder.write(buffer.subarray(0, size))).split('\n');
        pending = parts.pop();
        for (const line of parts) if (line) fn(line);
      }
      pending += decoder.end();
      if (pending) fn(pending);
    } finally { fs.closeSync(fd); }
  }
  function openDb() {
    if (dbReady && db && loadedDir === dir()) return db;
    const changedDir = loadedDir !== dir();
    loadedDir = dir();
    fs.mkdirSync(loadedDir, { recursive: true });
    db?.close();
    dbReady = false;
    if (changedDir) { known.clear(); boundThreads.clear(); }
    db = new DatabaseSync(path.join(loadedDir, 'memory.sqlite'));
    db.exec(`PRAGMA journal_mode=WAL;
      PRAGMA synchronous=NORMAL;
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, t INTEGER NOT NULL DEFAULT 0,
        thread_id TEXT NOT NULL DEFAULT '', seq INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS messages_time ON messages(t, seq);
      CREATE INDEX IF NOT EXISTS messages_seq ON messages(seq);
      CREATE INDEX IF NOT EXISTS messages_thread_time ON messages(thread_id, t, seq);
      CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(content, content='messages', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2');
      CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
        INSERT INTO messages_fts(rowid, content) VALUES (new.rowid, new.content);
      END;
      CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
        INSERT INTO messages_fts(messages_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
      END;
      CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE OF content ON messages WHEN new.content != old.content BEGIN
        INSERT INTO messages_fts(messages_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
        INSERT INTO messages_fts(rowid, content) VALUES (new.rowid, new.content);
      END;`);
    importLegacy();
    const conversations = path.join(loadedDir, 'conversations');
    if (fs.existsSync(conversations)) for (const name of fs.readdirSync(conversations).filter(name => /^\d{4}-\d\d-\d\d\.jsonl$/.test(name))) {
      const file = path.join(conversations, name);
      if (fs.statSync(file).size === 0) fs.rmSync(file);
    }
    revision = Number(db.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM messages').get().n) || 0;
    dbReady = true;
    return db;
  }
  function importLegacy() {
    if (db.prepare("SELECT value FROM meta WHERE key='legacy_imported'").get()) return;
    const folder = path.join(loadedDir, 'conversations');
    if (fs.existsSync(folder)) {
      const insert = db.prepare(`INSERT INTO messages(id, role, content, t, thread_id, seq, data) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET role=excluded.role, content=excluded.content, t=excluded.t,
        thread_id=excluded.thread_id, seq=excluded.seq, data=excluded.data`);
      db.exec('BEGIN');
      try {
        for (const name of fs.readdirSync(folder).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort()) {
          eachJsonLine(path.join(folder, name), line => {
            try {
              const m = JSON.parse(line);
              if (['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
                insert.run(m.id || key(m), m.role, m.content, m.t || 0, m.threadId || '', m.seq || 0, JSON.stringify(m));
            } catch { /* a torn last append */ }
          });
        }
        db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES ('legacy_imported','1')").run();
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    } else db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES ('legacy_imported','1')").run();
  }
  function threadFile(thread) {
    const stored = thread.legacyHistoryFile || thread.historyFile;
    const name = /^[a-f0-9]{64}\.json$/.test(stored || '') ? stored : `${createHash('sha256').update(String(thread.id)).digest('hex')}.json`;
    return path.join(loadedDir, 'threads', name);
  }
  function bindThreadHistory(threadId, history) {
    const database = openDb(), update = database.prepare('UPDATE messages SET thread_id=?, data=? WHERE id=?');
    const lookup = database.prepare('SELECT thread_id, data FROM messages WHERE id=?');
    for (const message of history || []) {
      const id = key(message);
      if (boundThreads.get(id) === threadId) continue;
      const row = lookup.get(id);
      if (!row) {
        archive([{ ...message, threadId }]);
        rememberBound(id, threadId);
        continue;
      }
      if (row.thread_id === threadId) { rememberBound(id, threadId); continue; }
      const record = JSON.parse(row.data);
      Object.assign(record, message, { id, threadId });
      update.run(threadId, JSON.stringify(record), id);
      rememberBound(id, threadId);
    }
  }
  function snapshot(data) {
    if (!data.threads) return data;
    const threads = data.threads.map(thread => {
      if (Array.isArray(thread.history)) {
        bindThreadHistory(thread.id, thread.history);
        const history = thread.history;
        thread.count = history.length;
        thread.search = history.filter(m => m.role === 'user').map(m => String(m.content || '')).join(' ').slice(-5000);
        thread.created ||= history[0]?.t;
        thread.updated ||= history.at(-1)?.t;
      }
      const { history: omitted, historyFile: oldFile, ...metadata } = thread;
      return metadata;
    });
    const { history, ...snapshotData } = data;
    return { ...snapshotData, threads };
  }
  function threadHistory(id) {
    const current = read();
    const thread = (current.threads || []).find(item => item.id === id);
    if (!thread) return id === (current.activeThread || 'original') || id === 'original' ? current.history || [] : [];
    if (Array.isArray(thread.history)) return thread.history;
    const rows = openDb().prepare('SELECT data FROM messages WHERE thread_id=? ORDER BY t, seq').all(id);
    if (rows.length && (!Number.isFinite(thread.count) || rows.length === thread.count)) return rows.map(row => JSON.parse(row.data));
    if (!/^[a-f0-9]{64}\.json$/.test(thread.legacyHistoryFile || thread.historyFile || '')) return rows.map(row => JSON.parse(row.data));
    const source = threadFile(thread);
    return (json(source) || json(`${source}.bak`))?.history || [];
  }
  function threadInfo(id) {
    const thread = (read().threads || []).find(item => item.id === id);
    if (!thread) return null;
    const totals = openDb().prepare('SELECT COUNT(*) AS count, MIN(t) AS created, MAX(t) AS updated FROM messages WHERE thread_id=?').get(id);
    thread.count = Number(totals.count) || 0;
    thread.created ||= totals.created || undefined;
    thread.updated = Math.max(Number(thread.updated) || 0, Number(totals.updated) || 0) || undefined;
    if (typeof thread.search === 'string') return thread;
    const history = threadHistory(id);
    thread.count = history.length;
    thread.search = history.filter(m => m.role === 'user').map(m => String(m.content || '')).join(' ').slice(-5000);
    thread.created ||= history[0]?.t;
    thread.updated ||= history.at(-1)?.t;
    return thread;
  }
  function archive(history) {
    const database = openDb(), insert = database.prepare(`INSERT INTO messages(id, role, content, t, thread_id, seq, data) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET role=excluded.role, content=excluded.content, t=excluded.t,
      thread_id=excluded.thread_id, seq=excluded.seq, data=excluded.data`);
    const existing = database.prepare('SELECT data FROM messages WHERE id=?');
    const archived = [];
    for (const m of history || []) {
      if (!['user', 'assistant'].includes(m?.role) || typeof m.content !== 'string') continue;
      const id = key(m), content = JSON.stringify(payload(m)), digest = sig(content);
      if (known.get(id) === digest) continue;
      const previous = existing.get(id)?.data;
      if (previous && JSON.stringify(payload(JSON.parse(previous))) === content) { remember(id, digest); continue; }
      const record = { ...payload(m), id, savedAt: Date.now(), seq: ++revision };
      archived.push(record);
      remember(id, digest);
    }
    if (archived.length) {
      database.exec('BEGIN');
      try {
        for (const m of archived) insert.run(m.id, m.role, m.content, m.t || 0, m.threadId || '', m.seq, JSON.stringify(m));
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); revision -= archived.length; throw error; }
      for (const m of archived) if (m.threadId) rememberBound(m.id, m.threadId);
    }
  }
  function remember(id, digest) {
    known.delete(id);
    known.set(id, digest);
    if (known.size > 500) known.delete(known.keys().next().value);
  }
  function* iterateRecords({ threadId } = {}) {
    const query = threadId === undefined ? 'SELECT data FROM messages ORDER BY t, seq' : 'SELECT data FROM messages WHERE thread_id=? ORDER BY t, seq';
    const rows = threadId === undefined ? openDb().prepare(query).iterate() : openDb().prepare(query).iterate(threadId);
    for (const row of rows) try { yield JSON.parse(row.data); } catch { /* corrupted row */ }
  }
  function records(options) { return [...iterateRecords(options)]; }
  function recordsBetween(start, end, { excludeThreads = [], limit = 20 } = {}) {
    const hidden = [...excludeThreads];
    const clause = hidden.length ? ` AND thread_id NOT IN (${hidden.map(() => '?').join(',')})` : '';
    return openDb().prepare(`SELECT data FROM messages WHERE t>=? AND t<? AND json_extract(data, '$.memoryExcluded') IS NOT 1${clause} ORDER BY t DESC, seq DESC LIMIT ?`)
      .all(start, end, ...hidden, limit).map(row => JSON.parse(row.data)).reverse();
  }
  function rethreadRecords(threadFor) {
    const database = openDb(), update = database.prepare('UPDATE messages SET thread_id=?, data=? WHERE id=? AND thread_id=\'\'');
    const page = database.prepare("SELECT rowid, id, data FROM messages WHERE rowid>? AND thread_id='' ORDER BY rowid LIMIT 500");
    database.exec('BEGIN');
    try {
      let after = 0;
      for (;;) {
        const rows = page.all(after);
        if (!rows.length) break;
        for (const row of rows) {
          after = row.rowid;
          const m = JSON.parse(row.data), threadId = threadFor(m);
          if (!threadId) continue;
          m.threadId = threadId;
          update.run(threadId, JSON.stringify(m), row.id);
          rememberBound(row.id, threadId);
        }
      }
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  function read() {
    openDb();
    if (state && stateDir === loadedDir) return state;
    state = null;
    const file = path.join(loadedDir, 'memory.json'), primary = json(file), old = legacy();
    const snapshotRevision = primary?._archiveSeq;
    state = primary || json(`${file}.bak`) || (old && (json(old) || json(`${old}.bak`))) || {};
    // Import legacy thread files one at a time; keep them as recovery copies until SQLite is verified.
    let changed = false;
    for (const thread of state.threads || []) {
      const hadHistory = Array.isArray(thread.history);
      const oldName = thread.legacyHistoryFile || thread.historyFile;
      const oldThreadFile = /^[a-f0-9]{64}\.json$/.test(oldName || '') ? threadFile(thread) : null;
      const history = hadHistory ? thread.history : oldThreadFile
        ? (json(threadFile(thread)) || json(`${threadFile(thread)}.bak`))?.history || [] : [];
      if (history.length) bindThreadHistory(thread.id, history);
      if (!Number.isFinite(thread.count) || typeof thread.search !== 'string') {
        thread.count = history.length;
        thread.search = history.filter(m => m.role === 'user').map(m => String(m.content || '')).join(' ').slice(-5000);
        thread.created ||= history[0]?.t;
        thread.updated ||= history.at(-1)?.t;
        changed = true;
      }
      if (hadHistory) {
        delete thread.history;
        changed = true;
      }
      if (thread.historyFile && oldThreadFile) { thread.legacyHistoryFile = thread.historyFile; delete thread.historyFile; changed = true; }
    }
    const database = openDb();
    const pending = Number.isFinite(snapshotRevision)
      ? database.prepare('SELECT data FROM messages WHERE seq>? ORDER BY t, seq').all(snapshotRevision)
      : [];
    const hasMessages = Boolean(database.prepare('SELECT 1 FROM messages LIMIT 1').get());
    if ((!primary && hasMessages) || !Array.isArray(state.history)) {
      const activeId = state.activeThread || 'original';
      const active = database.prepare('SELECT data FROM messages WHERE thread_id=? ORDER BY t DESC, seq DESC LIMIT 200').all(activeId);
      const rows = active.length ? active : database.prepare('SELECT data FROM messages ORDER BY t DESC, seq DESC LIMIT 200').all();
      state.history = rows.map(row => JSON.parse(row.data)).reverse();
    } else if (pending.length) {
      const merged = new Map(state.history.map(m => [key(m), m]));
      for (const row of pending) {
        const m = JSON.parse(row.data), { savedAt, seq, ...message } = m;
        merged.set(key(m), message);
      }
      state.history = [...merged.values()].slice(-200);
    }
    archive(state.history);
    const activeThread = (state.threads || []).find(thread => thread.id === (state.activeThread || 'original'));
    if (activeThread) {
      bindThreadHistory(activeThread.id, state.history);
    }
    state._archiveSeq = revision;
    stateDir = loadedDir;
    if (!primary || snapshotRevision !== revision || changed) atomic(file, snapshot(state));
    return state;
  }
  function save(patch) {
    const next = { ...read(), ...patch };
    if (Array.isArray(patch.history)) archive(patch.history);
    for (const thread of patch.threads || []) if (Array.isArray(thread.history)) archive(thread.history.map(message => ({ ...message, threadId: thread.id })));
    next._archiveSeq = revision;
    atomic(path.join(loadedDir, 'memory.json'), snapshot(next));
    state = next;
    return state;
  }
  function recall(query, { limit = 12, exclude = [], excludeMessages = [], excludeThreads = [], recent = false } = {}) {
    read();
    const words = [...new Set(String(query).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])]
      .filter(w => !/^(это|как|что|для|мне|тебя|сейчас|просто|the|and|you|this|that)$/.test(w))
      .map(w => w.slice(0, Math.max(3, w.length - 2)));
    if (!words.length) return [];
    const database = openDb(), skip = new Set(exclude.map(m => m.content));
    const skipIds = new Set(excludeMessages.map(key)), skipThreads = new Set(excludeThreads);
    const facts = (state.facts || []).filter(x => typeof x === 'string').map(content => ({ role: 'user', content, t: 0 }));
    if (recent) {
      const excluded = [...skipThreads];
      const notHidden = ` AND json_extract(data, '$.memoryExcluded') IS NOT 1${excluded.length ? ` AND thread_id NOT IN (${excluded.map(() => '?').join(',')})` : ''}`;
      const last = database.prepare(`SELECT thread_id FROM messages WHERE role=?${notHidden} ORDER BY t DESC, seq DESC LIMIT 1`).get('user', ...excluded);
      const threadId = last?.thread_id || '';
      const rows = threadId && !skipThreads.has(threadId)
        ? database.prepare(`SELECT data FROM messages WHERE thread_id=?${notHidden} ORDER BY t DESC, seq DESC LIMIT 30`).all(threadId, ...excluded)
        : database.prepare(`SELECT data FROM messages WHERE 1=1${notHidden} ORDER BY t DESC, seq DESC LIMIT 30`).all(...excluded);
      const history = rows.map(row => JSON.parse(row.data)).filter(m => !skipIds.has(m.id || key(m)) && !skipThreads.has(m.threadId));
      return history.slice(0, 8).reverse().map(m => `${m.role === 'user' ? 'User' : 'Capri'}: ${m.content.slice(0, 1600)}`);
    }
    const scoreSql = words.map(() => 'CASE WHEN instr(lower(m.content), ?) > 0 THEN 1 ELSE 0 END').join(' + ');
    const match = words.map(w => `"${w.replaceAll('"', '""')}"*`).join(' OR ');
    const rows = database.prepare(`SELECT m.data, (${scoreSql}) AS score FROM messages_fts f JOIN messages m ON m.rowid=f.rowid
      WHERE messages_fts MATCH ? AND json_extract(m.data, '$.memoryExcluded') IS NOT 1 AND (m.role='user' OR m.content LIKE '%[[did:%') ORDER BY score DESC, m.t DESC LIMIT 500`).all(...words, match);
    const selected = rows.map(row => ({ m: JSON.parse(row.data), score: Number(row.score) }))
      .filter(({ m }) => ['user', 'assistant'].includes(m.role) && (m.role === 'user' || /\[\[did:/.test(m.content))
        && !skip.has(m.content) && !skipIds.has(m.id || key(m)) && !skipThreads.has(m.threadId))
      .slice(0, limit);
    const found = new Map();
    const assistantsAfter = database.prepare(`SELECT data FROM messages WHERE role='assistant' AND t>=?
      AND (?='' OR thread_id=?) AND seq>? ORDER BY t, seq LIMIT 8`);
    const nextUser = database.prepare("SELECT MIN(seq) AS n FROM messages WHERE role='user' AND seq>?");
    for (const { m } of selected) {
      found.set(m.id || key(m), m);
      if (m.role !== 'user') continue;
      const end = nextUser.get(m.seq || 0).n || Number.MAX_SAFE_INTEGER;
      for (const row of assistantsAfter.all(m.t || 0, m.threadId || '', m.threadId || '', m.seq || 0)) {
        const reply = JSON.parse(row.data);
        if ((reply.seq || 0) >= end) break;
        if (!reply.memoryExcluded && !skip.has(reply.content) && !skipIds.has(reply.id || key(reply)) && !skipThreads.has(reply.threadId)) found.set(reply.id || key(reply), reply);
      }
    }
    for (const m of facts) if (!skip.has(m.content) && words.some(w => m.content.toLowerCase().includes(w))) found.set(key(m), m);
    return [...found.values()].sort((a, b) => (a.t || 0) - (b.t || 0))
      .map(m => `${m.role === 'user' ? 'User' : 'Capri'}: ${m.content.slice(0, 1600)}`);
  }
  function forget(messages) {
    read();
    const database = openDb();
    const remove = database.prepare('DELETE FROM messages WHERE t=? AND role=? AND content=?');
    const identity = m => `${m.t || ''}:${m.role}:${m.content}`;
    const identities = new Set(messages.map(identity));
    database.exec('BEGIN');
    try {
      for (const identity of identities) {
        const first = identity.indexOf(':'), second = identity.indexOf(':', first + 1);
        const t = Number(identity.slice(0, first)) || 0, role = identity.slice(first + 1, second), content = identity.slice(second + 1);
        remove.run(t, role, content);
      }
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
    const folder = path.join(loadedDir, 'conversations');
    if (fs.existsSync(folder)) for (const name of fs.readdirSync(folder).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f))) {
      const file = path.join(folder, name), tmp = `${file}.${process.pid}.tmp`, out = fs.openSync(tmp, 'w');
      try {
        eachJsonLine(file, line => {
          try { const m = JSON.parse(line); if (!identities.has(`${m.t || ''}:${m.role}:${m.content}`)) fs.writeSync(out, `${line}\n`); } catch { /* drop torn rows */ }
        });
      } finally { fs.closeSync(out); }
      fs.renameSync(tmp, file);
      if (fs.statSync(file).size === 0) fs.rmSync(file);
    }
    revision = Number(database.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM messages').get().n) || 0;
    known.clear();
    boundThreads.clear();
    if (state) {
      state._archiveSeq = revision;
      state.history = (state.history || []).filter(message => !identities.has(identity(message)));
      const affectedThreads = new Set();
      for (const thread of state.threads || []) {
        let history = Array.isArray(thread.history) ? thread.history : null;
        const oldName = thread.legacyHistoryFile || thread.historyFile;
        if (!history && /^[a-f0-9]{64}\.json$/.test(oldName || '')) history = (json(threadFile(thread)) || {})?.history || null;
        if (history) {
          history = history.filter(message => !identities.has(identity(message)));
          if (Array.isArray(thread.history)) thread.history = history;
          thread.count = history.length;
          thread.search = history.filter(message => message.role === 'user').map(message => String(message.content || '')).join(' ').slice(-5000);
          if (oldName && /^[a-f0-9]{64}\.json$/.test(oldName)) {
            const file = threadFile(thread), temporary = `${file}.${process.pid}.tmp`;
            fs.writeFileSync(temporary, JSON.stringify({ history }), 'utf8');
            fs.renameSync(temporary, file);
            try { fs.rmSync(`${file}.bak`, { force: true }); } catch { /* already gone */ }
          }
        }
        if (messages.some(message => message.threadId === thread.id)) { thread.summary = null; affectedThreads.add(thread.id); }
      }
      if (affectedThreads.has(state.activeThread || 'original')) state.summary = null;
      atomic(path.join(loadedDir, 'memory.json'), snapshot(state));
    }
  }
  function groupRecords(threadFor) {
    const database = openDb(), page = database.prepare('SELECT rowid, id, thread_id, data FROM messages WHERE rowid>? ORDER BY rowid LIMIT 500');
    const update = database.prepare('UPDATE messages SET thread_id=?, data=? WHERE id=?');
    let count = 0;
    database.exec('BEGIN');
    try {
      let after = 0;
      for (;;) {
        const rows = page.all(after);
        if (!rows.length) break;
        for (const row of rows) {
          after = row.rowid;
          const message = JSON.parse(row.data), threadId = threadFor(message, row.thread_id);
          if (!threadId) continue;
          message.threadId = threadId;
          update.run(threadId, JSON.stringify(message), row.id);
          rememberBound(row.id, threadId);
          count++;
        }
      }
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
    return count;
  }
  function setThreadExcluded(id, excluded) {
    const database = openDb(), rows = database.prepare('SELECT id, data FROM messages WHERE thread_id=?').all(id);
    const update = database.prepare('UPDATE messages SET data=? WHERE id=?');
    database.exec('BEGIN');
    try {
      for (const row of rows) {
        const message = JSON.parse(row.data);
        if (excluded) message.memoryExcluded = true;
        else delete message.memoryExcluded;
        update.run(JSON.stringify(message), row.id);
      }
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
    const mark = message => {
      const next = { ...message };
      if (excluded) next.memoryExcluded = true;
      else delete next.memoryExcluded;
      return next;
    };
    const thread = (state?.threads || []).find(item => item.id === id);
    if (thread && Array.isArray(thread.history)) thread.history = thread.history.map(mark);
    if ((state?.activeThread || 'original') === id && Array.isArray(state.history)) state.history = state.history.map(mark);
  }
  return { read, save, recall, records, recordsBetween, iterateRecords, rethreadRecords, groupRecords, setThreadExcluded, forget, dir, threadHistory, threadInfo };
}
module.exports = { createMemoryStore };
