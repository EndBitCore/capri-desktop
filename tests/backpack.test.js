'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackpackStore } = require('../src/main/backpack-store');

test('a linked folder operates on the original files and unlink only removes the reference', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-folder-link-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const vault = path.join(root, 'vault'), source = path.join(root, 'original');
  fs.mkdirSync(source);
  const original = path.join(source, 'original.txt');
  fs.writeFileSync(original, 'before');
  const store = createBackpackStore(() => vault);
  assert.throws(() => store.linkFolder(original), /Выберите папку/);
  const folder = store.linkFolder(source);
  assert.equal(store.linkFolder(source).id, folder.id);
  assert.equal(fs.existsSync(path.join(vault, 'original')), false);
  const [file] = store.load().items.filter(item => item.tabId === folder.id);
  assert.equal(store.file(file), fs.realpathSync(original));
  store.writeText(file.id, 'after');
  assert.equal(fs.readFileSync(original, 'utf8'), 'after');
  const [added] = store.add({ text: 'new note', tabId: folder.id });
  assert.equal(path.dirname(store.file(added)), fs.realpathSync(source));
  store.renameTab(folder.id, 'Alias');
  assert.equal(fs.existsSync(original), true);
  fs.writeFileSync(path.join(source, 'outside.txt'), 'external change');
  assert(store.load().items.some(item => item.name === 'outside.txt' && item.tabId === folder.id));
  const local = store.createTab('Local');
  const moved = store.moveToTab(added.id, local.id);
  assert.equal(path.dirname(store.file(moved)), path.join(vault, 'Local'));
  store.deleteTab(folder.id);
  assert(!store.load().tabs.some(tab => tab.id === folder.id));
  assert.deepEqual(fs.readdirSync(source).sort(), ['original.txt', 'outside.txt']);
});

test('Windows shortcuts can be imported, migrated and moved as real .url files',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'capri-link-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,'vault'),store=createBackpackStore(()=>dir);
  const address='https://example.com/old';
  const [saved]=store.add({text:address});
  const old=path.join(dir,'old-link.txt');
  fs.renameSync(store.file(saved),old);
  fs.writeFileSync(old,address);
  const index=path.join(dir,'inventory.json');
  const legacy=JSON.parse(fs.readFileSync(index,'utf8'));
  Object.assign(legacy.items[0],{name:'old-link.txt',asset:'old-link.txt'});
  fs.writeFileSync(index,JSON.stringify(legacy));
  const [migrated]=store.load().items;
  assert.equal(migrated.id,saved.id);
  assert.equal(migrated.name,'old-link.url');
  assert.equal(fs.existsSync(old),false);
  const imported=path.join(root,'new.url');
  fs.writeFileSync(imported,'[InternetShortcut]\r\nURL=https://example.com/new\r\n');
  const [item]=store.add({files:[imported],move:true});
  assert.equal(item.kind,'link');assert.equal(item.text,'https://example.com/new');
  assert.equal(fs.existsSync(imported),false);
  const output=store.exportTo(item.id,root);
  assert.equal(fs.existsSync(output.path),true);
  assert.equal(store.load().items.some(x=>x.id===item.id),false);
});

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
  assert.match(link.name, /\.url$/i);
  assert.match(fs.readFileSync(store.file(link), 'utf8'), /\[InternetShortcut\]\r?\nURL=https:\/\/example\.com\/hello\?a=1/);
  assert.equal(link.text, 'https://example.com/hello?a=1');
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

test('import falls back to main tab when the requested tab was removed', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-stale-import-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = createBackpackStore(() => path.join(root, 'Capri-chip'));
  const stale = store.createTab('Временная');
  store.deleteTab(stale.id);
  const source = path.join(root, 'import.txt');
  fs.writeFileSync(source, 'imported');
  const [item] = store.add({ files: [source], tabId: stale.id, move: true });
  assert.equal(item.tabId, 'main');
  assert.equal(fs.readFileSync(store.file(item), 'utf8'), 'imported');
  assert.throws(() => store.moveToTab(item.id, stale.id), /Вкладка не найдена/);
});

test('inventory rejects nested creation and moves without changing files', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-flat-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = createBackpackStore(() => path.join(root, 'Capri-chip'));
  const parent = store.createTab('Work');
  const sibling = store.createTab('Project');
  const [item] = store.add({text:'Preserve content',tabId:sibling.id});
  assert.throws(() => store.createTab('Nested', parent.id), /вложенные/);
  assert.throws(() => store.moveTab(sibling.id, parent.id), /вложенные/);
  assert.equal(store.load().tabs.length, 3);
  assert.equal(store.load().items[0].id, item.id);
  assert.equal(fs.readFileSync(store.file(item), 'utf8'), 'Preserve content');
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
  const tabFolder = dir;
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

test('manual shelf order persists for chips and folders including last position', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-shelf-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  let store = createBackpackStore(() => root);
  const [a] = store.add({text:'Shelf A'});
  const [b] = store.add({text:'Shelf B'});
  store.move(a.id, b.id);
  assert.equal(store.load().items[0].id, a.id);
  store.move(a.id, null);
  assert.equal(store.load().items.at(-1).id, a.id);
  const first = store.createTab('First');
  const second = store.createTab('Second');
  store.reorderTab(second.id, first.id);
  let tabs = store.load().tabs;
  assert.equal(tabs[tabs.findIndex(tab => tab.id === first.id)-1].id, second.id);
  store.reorderTab(second.id, null);
  store = createBackpackStore(() => root);
  assert.equal(store.load().tabs.at(-1).id, second.id);
  assert.equal(store.load().items.at(-1).id, a.id);
});


test('Capri-chip root discovers existing folders and files and preserves the former default folder', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'capri-root-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const storage=path.join(root,'Capri-chip');
  for(const name of ['Основное','Бубылда','Программы']) fs.mkdirSync(path.join(storage,name),{recursive:true});
  fs.writeFileSync(path.join(storage,'Основное','kept.txt'),'kept');
  fs.writeFileSync(path.join(storage,'Бубылда','image.txt'),'image');
  fs.writeFileSync(path.join(storage,'Программы','shortcut.lnk'),'shortcut');
  fs.writeFileSync(path.join(storage,'loose.txt'),'loose');
  fs.writeFileSync(path.join(storage,'inventory.json'),JSON.stringify({
    tabs:[{id:'main',name:'Основное',folder:'Основное'},{id:'b',name:'Бубылда',folder:'Бубылда'}],
    items:[{id:'kept',name:'kept.txt',asset:'kept.txt',folder:'Основное',tabId:'main',kind:'text',text:'kept'}]
  }));
  let store=createBackpackStore(()=>storage);
  const state=store.load();
  assert.equal(state.tabs.find(folder=>folder.id==='main').folder,'');
  assert.equal(state.tabs.find(folder=>folder.id==='main').name,'Capri-chip');
  assert.equal(state.tabs.length,4);
  assert.equal(state.items.length,4);
  const kept=state.items.find(item=>item.id==='kept');
  assert.notEqual(kept.tabId,'main');
  assert.equal(fs.readFileSync(store.file(kept),'utf8'),'kept');
  assert.equal(state.items.find(item=>item.name==='loose.txt').tabId,'main');
  assert.ok(state.tabs.some(folder=>folder.name==='Программы'));
  assert.ok(!state.items.some(item=>item.name.startsWith('inventory.json')));
  const added=store.add({text:'new'});
  assert.equal(path.dirname(store.file(added[0])),storage);
  assert.throws(()=>store.deleteTab('main'));
  assert.throws(()=>store.renameTab('main','oops'));
  store=createBackpackStore(()=>storage);
  assert.deepEqual(store.load().tabs,state.tabs);
  assert.equal(store.load().items.length,5);
});
