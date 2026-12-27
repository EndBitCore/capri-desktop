'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

const WRITES = new Set(['create_file', 'edit_file', 'append_to_file']);
const digest = data => createHash('sha256').update(data).digest('hex');
function inspect(file) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 32 * 1024 * 1024) return null;
    const bytes = fs.readFileSync(file);
    return { exists: true, hash: digest(bytes), bytes };
  } catch (error) {
    if (error.code === 'ENOENT') return { exists: false, hash: null };
    throw error;
  }
}

class OperationJournal {
  constructor(directory) { this.directory = directory; }
  prepare(tool, args) {
    if (!this.directory || !WRITES.has(tool)) return null;
    const file = require('./docs').resolve(args.path);
    const before = inspect(file);
    if (!before) return null;
    fs.mkdirSync(this.directory, { recursive: true });
    const id = randomUUID();
    const entry = { id, file, tool, before: before.hash, existed: before.exists, state: 'prepared', at: Date.now() };
    if (before.exists) fs.writeFileSync(path.join(this.directory, id + '.backup'), before.bytes, { flag: 'wx' });
    this.save(entry);
    return entry;
  }
  save(entry) {
    const file = path.join(this.directory, entry.id + '.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(entry));
    fs.renameSync(file + '.tmp', file);
  }
  finish(entry) {
    if (!entry) return null;
    const after = inspect(entry.file);
    entry.after = after?.hash;
    entry.state = after && after.hash !== entry.before ? 'changed' : 'unchanged';
    this.save(entry);
    return { id: entry.id, path: entry.file, recoverable: entry.state === 'changed' };
  }
  read(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid operation ID');
    return JSON.parse(fs.readFileSync(path.join(this.directory, id + '.json'), 'utf8'));
  }
  restore(id) {
    const entry = this.read(id);
    if (entry.state !== 'changed') throw Error('This operation cannot be restored');
    const current = inspect(entry.file);
    if (!current || current.hash !== entry.after) throw Error('File changed after this operation. Restore cancelled.');
    if (entry.existed) {
      const bytes = fs.readFileSync(path.join(this.directory, id + '.backup'));
      if (digest(bytes) !== entry.before) throw Error('Backup integrity check failed');
      fs.writeFileSync(entry.file, bytes);
    } else {
      fs.unlinkSync(entry.file);
    }
    entry.state = 'restored';
    this.save(entry);
    return { ok: true, path: entry.file, restored: true };
  }
}
module.exports = { OperationJournal };
