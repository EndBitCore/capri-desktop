'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackpackStore } = require('../src/main/backpack-store');

test('chips survive restart, source deletion and index corruption; removal preserves originals', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-backpack-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'memory', 'backpack');
  let store = createBackpackStore(() => dir);
  const [text] = store.add({ text: 'const answer = 42;\n<script>not executable</script>' });
  store.add({ text: text.text });
  assert.equal(store.load().items.length, 1);
  const [link] = store.add({ text: 'https://example.com/hello?a=1' });
  assert.equal(link.kind, 'link');
  const original = path.join(root, 'notes.txt'); fs.writeFileSync(original, 'precious');
  const [file] = store.add({ files: [original] });
  fs.unlinkSync(original);
  store.update(text.id, '#код, промпт'); store.setWatch(true);
  store = createBackpackStore(() => dir);
  assert.equal(fs.readFileSync(store.file(file), 'utf8'), 'precious');
  assert.deepEqual(store.load().items.find(item => item.id === text.id).tags, ['код', 'промпт']);
  assert.equal(store.load().watch, true);
  store.move(text.id, file.id);
  assert.equal(store.load().items[store.load().items.findIndex(item => item.id === file.id) - 1].id, text.id);
  fs.writeFileSync(path.join(dir, 'inventory.json'), '{broken');
  assert.equal(store.load().items.length, 3);
  store.setWatch(false);
  const kept = path.join(root, 'keep.txt'); fs.writeFileSync(kept, 'keep');
  const [copy] = store.add({ files: [kept] }); store.remove(copy.id);
  assert.equal(fs.readFileSync(kept, 'utf8'), 'keep');
  assert.equal(fs.existsSync(store.file(copy)), false);
  const [taken] = store.add({ files: [kept] });
  const released = store.withdraw(taken.id);
  assert.equal(store.load().items.some(item => item.id === taken.id), false);
  assert.equal(fs.readFileSync(released.path, 'utf8'), 'keep');
  assert.equal(fs.existsSync(store.file(taken)), false);
  store.add({ files: [released.path] });
  assert.equal(store.load().items.some(item => item.name === taken.name), true);
  fs.writeFileSync(path.join(dir, 'inventory.json'), '{broken');
  assert.equal(store.load().items.some(item => item.id === copy.id), false);
  assert.throws(() => store.file({ asset: '../escape' }), /Некорректный/);
  assert.throws(() => store.add({ files: [root] }), /архив/);
  assert.throws(() => store.add({ text: ' ' }), /Буфер пуст/);
});

test('missing files disappear from inventory and stay gone after restart', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-backpack-missing-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Capri-chip');
  const store = createBackpackStore(() => dir);
  const source = path.join(root, 'picture.jpg');
  fs.writeFileSync(source, 'picture');
  const [item] = store.add({ files: [source] });
  fs.unlinkSync(store.file(item));
  assert.equal(store.load().items.some(entry => entry.id === item.id), false);
  assert.equal(createBackpackStore(() => dir).load().items.some(entry => entry.id === item.id), false);
  assert.equal(fs.readFileSync(source, 'utf8'), 'picture');
});

test('managed collections transfer folders and files, keep requested copies and migrate the old inventory', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-collections-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const legacy = path.join(root, 'legacy');
  const original = createBackpackStore(() => legacy).add({ text: 'Первая строка\nВторая' })[0];
  // The old layout kept assets beside inventory.json and gave them opaque names.
  const oldStore = createBackpackStore(() => legacy);
  fs.renameSync(oldStore.file(original), path.join(legacy, 'old.txt'));
  fs.writeFileSync(path.join(legacy, 'inventory.json'), JSON.stringify({ items: [{ ...original, folder: undefined, asset: 'old.txt' }] }));
  let destination = path.join(root, 'Capri-chip');
  const store = createBackpackStore(() => destination, () => legacy);
  assert.equal(fs.readFileSync(store.file(store.load().items[0]), 'utf8'), original.text);
  assert.equal(store.load().items[0].name, 'Первая строка.txt');

  const folder = path.join(root, 'Папка');
  const desktop = path.join(root, 'desktop');
  fs.mkdirSync(folder); fs.mkdirSync(desktop);
  fs.writeFileSync(path.join(folder, 'archive.zip'), 'archive');
  const collection = store.createTab('Работа');
  const [stored] = store.add({ files: [folder], tabId: collection.id, move: true });
  assert.equal(stored.directory, true);
  assert.equal(fs.existsSync(folder), false);
  assert.equal(fs.readFileSync(path.join(store.file(stored), 'archive.zip'), 'utf8'), 'archive');
  const copied = store.exportTo(stored.id, desktop, { copy: true });
  assert.equal(store.load().items.some(item => item.id === stored.id), true);
  const exported = store.exportTo(stored.id, desktop);
  assert.equal(store.load().items.some(item => item.id === stored.id), false);
  assert.equal(path.basename(exported.path), 'Папка (2)');
  assert.equal(fs.readFileSync(path.join(exported.path, 'archive.zip'), 'utf8'), 'archive');
  assert.equal(fs.existsSync(copied.path), true);

  const nextRoot = store.relocate(path.join(root, 'other-disk', 'Capri-chip'));
  destination = nextRoot;
  assert.equal(store.load().tabs[1].name, 'Работа');
  assert.equal(fs.readFileSync(store.file(store.load().items[0]), 'utf8'), original.text);
});

test('togglePin persists and deleteTab transfers items safely while guarding the last tab', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-tabs-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Capri-chip');
  let store = createBackpackStore(() => dir);
  const work = store.createTab('Работа');
  const [chip] = store.add({ text: 'Закреплённая заметка', tabId: work.id });
  assert.equal(store.togglePin(chip.id), true);

  store = createBackpackStore(() => dir);
  assert.equal(store.load().items.find(item => item.id === chip.id).pinned, true);
  assert.equal(store.togglePin(chip.id), false);

  const deleted = store.deleteTab(work.id);
  assert.equal(deleted.movedCount, 1);
  assert.equal(deleted.fallbackTabId, 'main');
  assert.equal(store.load().tabs.length, 1);

  const moved = store.load().items.find(item => item.id === chip.id);
  assert.equal(moved.tabId, 'main');
  assert.equal(fs.readFileSync(store.file(moved), 'utf8'), 'Закреплённая заметка');
  assert.equal(fs.existsSync(path.join(dir, 'Работа')), false);
  assert.throws(() => store.deleteTab('main'), /последнюю/);
});

test('Explorer changes in chip folders appear in inventory', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-explorer-sync-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = createBackpackStore(() => path.join(root, 'Capri-chip'));
  const work = store.createTab('Работа');
  const folder = path.join(root, 'Capri-chip', work.folder);
  const outside = path.join(root, 'outside.txt');
  fs.writeFileSync(outside, 'moved in');
  fs.renameSync(outside, path.join(folder, 'outside.txt'));
  const [item] = store.load().items;
  assert.equal(item.name, 'outside.txt');
  assert.equal(item.tabId, work.id);
  assert.equal(fs.existsSync(outside), false);
  assert.equal(store.load().items.length, 1);
  fs.renameSync(store.file(item), outside);
  assert.equal(store.load().items.length, 0);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'moved in');
});

test('reconciliation ignores staging/system files and rename persists on disk', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-ignore-rename-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Capri-chip');
  let store = createBackpackStore(() => dir);
  const source = path.join(root, 'draft.txt');
  fs.writeFileSync(source, 'hello rename');
  const [chip] = store.add({ files: [source] });
  const tabFolder = path.join(dir, 'Основное');
  fs.writeFileSync(path.join(tabFolder, 'desktop.ini'), '[ViewState]');
  fs.writeFileSync(path.join(tabFolder, 'Thumbs.db'), 'thumb');
  fs.writeFileSync(path.join(tabFolder, '.capri-transfer-temp'), 'staging');

  const loaded = store.load();
  assert.equal(loaded.items.length, 1);

  const renamed = store.rename(chip.id, 'final.txt');
  assert.equal(renamed.name, 'final.txt');
  assert.equal(fs.existsSync(path.join(tabFolder, 'draft.txt')), false);
  assert.equal(fs.readFileSync(path.join(tabFolder, 'final.txt'), 'utf8'), 'hello rename');

  store = createBackpackStore(() => dir);
  assert.equal(store.load().items[0].name, 'final.txt');

  // Test restore() and isIgnoredPath
  const ignored = new Set();
  const guardedStore = createBackpackStore(() => dir, undefined, {
    isIgnoredPath: filePath => ignored.has(path.resolve(filePath).toLowerCase()),
  });
  const savedItem = guardedStore.load().items[0];
  const savedPath = path.resolve(guardedStore.file(savedItem)).toLowerCase();
  ignored.add(savedPath);
  guardedStore.forget(savedItem.id);
  assert.equal(guardedStore.load().items.length, 0);
  ignored.delete(savedPath);
  assert.equal(guardedStore.restore(savedItem), true);
  assert.equal(guardedStore.load().items[0].id, savedItem.id);
});
