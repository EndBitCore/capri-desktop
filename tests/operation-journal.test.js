'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { OperationJournal } = require('../src/main/operation-journal');

test('backups survive restart and restore exact bytes while refusing concurrent edits', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-journal-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const directory = path.join(root, 'journal');
  const file = path.join(root, 'example.txt');
  const original = Buffer.from([0, 255, 13, 10, 65]);
  fs.writeFileSync(file, original);
  let journal = new OperationJournal(directory);
  const entry = journal.prepare('edit_file', {path:file});
  fs.writeFileSync(file, 'changed');
  assert.equal(journal.finish(entry).recoverable, true);
  journal = new OperationJournal(directory);
  fs.writeFileSync(file, 'user edit');
  assert.throws(() => journal.restore(entry.id), /changed after/);
  assert.equal(fs.readFileSync(file,'utf8'), 'user edit');
  fs.writeFileSync(file, 'changed');
  assert.equal(journal.restore(entry.id).ok, true);
  assert.deepEqual(fs.readFileSync(file), original);
  assert.throws(() => journal.restore(entry.id), /cannot be restored/);
});

test('new files can be undone and unchanged or incomplete operations cannot', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-journal-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const journal = new OperationJournal(path.join(root,'journal'));
  const file = path.join(root,'new.txt');
  const entry = journal.prepare('create_file',{path:file});
  assert.throws(() => journal.restore(entry.id), /cannot be restored/);
  fs.writeFileSync(file,'new');
  journal.finish(entry);
  journal.restore(entry.id);
  assert.equal(fs.existsSync(file), false);
  const unchanged = journal.prepare('create_file',{path:file});
  assert.equal(journal.finish(unchanged).recoverable,false);
  assert.throws(() => journal.restore('../escape'), /Invalid/);
});
