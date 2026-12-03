'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

const mainTab = { id: 'main', name: 'Основное', folder: 'Основное' };
const media = /\.(png|jpe?g|gif|webp|bmp|avif|heic|svg|ico|tiff?|mp4|webm|mov|mkv|avi|wmv|flv|m4v)$/i;
const reserved = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const invalidName = /[<>:"/\\|?*\p{Cc}]/u;
const ignoredEntry = /^(?:\.capri-transfer-|desktop\.ini$|thumbs\.db$)/i;

function component(name) {
  if (typeof name !== 'string' || !name || name === '.' || name === '..' || invalidName.test(name) || /[ .]$/.test(name) || reserved.test(name)) {
    throw Error('Некорректный чип или имя файла.');
  }
  return name;
}

function sameTree(parent, candidate) {
  const delta = path.relative(parent, candidate);
  return delta === '' || (delta !== '..' && !delta.startsWith('..' + path.sep) && !path.isAbsolute(delta));
}

function available(directory, name, isDirectory = false) {
  component(name);
  const extension = isDirectory ? '' : path.extname(name);
  const stem = name.slice(0, name.length - extension.length);
  let destination = path.join(directory, name);
  for (let i = 2; fs.existsSync(destination); i++) destination = path.join(directory, `${stem.slice(0, 230)} (${i})${extension}`);
  return destination;
}

function copy(source, destination) {
  fs.cpSync(source, destination, { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true, preserveTimestamps: true });
}

function cleanup(file) {
  try { fs.rmSync(file, { recursive: true, force: true }); } catch { /* Leave the copy available if it is in use. */ }
}

// Keep the previous path recoverable until the inventory has been saved.
function transfer(source, destination) {
  try {
    fs.renameSync(source, destination);
    return { undo: () => fs.renameSync(destination, source), finish() {} };
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
  }
  const staging = path.join(path.dirname(source), `.capri-transfer-${randomUUID()}`);
  try {
    copy(source, destination);
    fs.renameSync(source, staging);
  } catch (error) {
    cleanup(destination);
    throw error;
  }
  return {
    undo() { fs.renameSync(staging, source); cleanup(destination); },
    finish() { cleanup(staging); },
  };
}

function createBackpackStore(dir, legacyDir, { isIgnoredPath } = {}) {
  const index = () => path.join(dir(), 'inventory.json');
  let migratedRoot;
  function readIndex(root) {
    const inventory = path.join(root, 'inventory.json');
    let found = false;
    for (const candidate of [inventory, `${inventory}.bak`]) {
      try {
        const state = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (Array.isArray(state.items)) return state;
        found = true;
      } catch (error) {
        if (error.code !== 'ENOENT') found = true;
      }
    }
    if (found) throw Error('Не удалось прочитать рюкзак. Файлы сохранены на диске.');
    return null;
  }

  function save(state) {
    fs.mkdirSync(dir(), { recursive: true });
    const file = index(), temp = `${file}.tmp`;
    const fd = fs.openSync(temp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(state, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { const old = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(old.items)) fs.copyFileSync(file, `${file}.bak`); } catch {}
    fs.renameSync(temp, file);
    return state;
  }

  function load() {
    const root = dir();
    let state = readIndex(root);
    if (!state && legacyDir && migratedRoot !== root) {
      const old = legacyDir();
      const legacy = old && path.resolve(old) !== path.resolve(root) && readIndex(old);
      if (legacy) {
        const target = path.join(root, mainTab.folder);
        fs.mkdirSync(target, { recursive: true });
        const created = [];
        try {
          const items = legacy.items.flatMap(item => {
            const source = path.join(old, component(item.asset));
            if (!fs.existsSync(source)) return [];
            const destination = available(target, item.name);
            created.push(destination);
            copy(source, destination);
            return [{ ...item, asset: path.basename(destination), tabId: mainTab.id, folder: mainTab.folder }];
          });
          state = save({ ...legacy, items, tabs: [{ ...mainTab }] });
        } catch (error) { created.forEach(cleanup); throw error; }
      }
      migratedRoot = root;
    }
    // The folders are the storage. Reconcile Explorer changes with the UI index.
    const tabs = state?.tabs || [{ ...mainTab }];
    const items = state?.items || [];
    const present = items.filter(item => {
      try { return fs.existsSync(file(item)); } catch { return false; }
    });
    let changed = present.length !== items.length;
    for (const group of tabs) {
      const folder = path.join(root, component(group.folder));
      if (!fs.existsSync(folder)) continue;
      const known = new Set(present.filter(item => item.tabId === group.id).map(item => item.asset.toLowerCase()));
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        if (ignoredEntry.test(entry.name)) continue;
        if (isIgnoredPath && isIgnoredPath(path.join(folder, entry.name))) continue;
        if (known.has(entry.name.toLowerCase()) || !entry.isFile() && !entry.isDirectory() && !entry.isSymbolicLink()) continue;
        const source = path.join(folder, entry.name);
        const stat = fs.lstatSync(source);
        present.push({ id: randomUUID(), name: entry.name, asset: entry.name,
          kind: entry.isFile() && media.test(entry.name) ? 'media' : 'file',
          tabId: group.id, folder: group.folder, directory: entry.isDirectory(),
          source, bytes: entry.isDirectory() ? 0 : stat.size,
          text: '', tags: [], created: stat.birthtimeMs || Date.now() });
        changed = true;
      }
    }
    if (changed) state = save({ ...state, tabs, items: present });
    return {
      watch: false,
      ...state,
      tabs: state?.tabs || [{ ...mainTab }],
      items: (state?.items || []).map(item => ({ tabId: mainTab.id, ...item })),
    };
  }

  function file(item) {
    if (!item) throw Error('Некорректный чип.');
    const folder = item.folder ? component(item.folder) : '';
    return path.join(dir(), folder, component(item.asset));
  }

  function tab(state, id = mainTab.id) {
    const entry = state.tabs.find(entry => entry.id === id);
    if (!entry) throw Error('Вкладка не найдена.');
    return entry;
  }

  function chip(state, id) {
    const item = state.items.find(entry => entry.id === id);
    if (!item) throw Error('Чип не найден.');
    return item;
  }

  function add({ text, files, png, tabId, move = false } = {}) {
    const state = load();
    const group = tab(state, tabId);
    const directory = path.join(dir(), component(group.folder));
    const added = [];
    const changes = [];
    const record = (name, destination, kind, extra) => {
      const item = { id: randomUUID(), name, asset: path.basename(destination), kind, tabId: group.id, folder: group.folder,
        text: '', tags: [], created: Date.now(), ...extra };
      state.items.unshift(item);
      added.push(item);
    };
    fs.mkdirSync(directory, { recursive: true });
    try {
      if (Array.isArray(files) && files.length) {
        if (files.length > 100) throw Error('За раз можно записать до 100 файлов.');
        const root = fs.realpathSync(dir());
        const sources = [...new Set(files.map(value => {
          if (typeof value !== 'string' || !path.isAbsolute(value)) throw Error('Нужен полный путь к файлу.');
          return path.resolve(value);
        }))].map(source => {
          const stat = fs.lstatSync(source);
          const physical = fs.realpathSync(source);
          if (sameTree(physical, root)) throw Error('Нельзя положить в чип папку, содержащую его хранилище, даже если добавить её как архив.');
          if (move && (sameTree(root, physical) || sameTree(dir(), source))) {
            throw Error('Этот файл уже находится в хранилище. Используйте перенос между вкладками.');
          }
          if (!stat.isFile() && !stat.isDirectory() && !stat.isSymbolicLink()) throw Error('Этот тип файла не поддерживается.');
          return { source, stat };
        });
        for (const { source, stat } of sources) {
          if (sources.some(entry => entry.source !== source && entry.stat.isDirectory() && sameTree(entry.source, source))) continue;
          const name = path.basename(source);
          const destination = available(directory, name, stat.isDirectory());
          if (move) changes.push(transfer(source, destination));
          else {
            changes.push({ undo: () => cleanup(destination), finish() {} });
            copy(source, destination);
          }
          record(path.basename(destination), destination, !stat.isDirectory() && media.test(name) ? 'media' : 'file', {
            directory: stat.isDirectory(), source, bytes: stat.isDirectory() ? 0 : stat.size,
          });
        }
      } else {
        let content, name, kind;
        if (png?.length) {
          if (png.length > 100 * 1024 * 1024) throw Error('Картинка слишком большая.');
          content = png; name = 'Буфер.png'; kind = 'media';
        } else if (typeof text === 'string' && text.trim()) {
          if (Buffer.byteLength(text) > 2 * 1024 * 1024) throw Error('Текст чипа — до 2 МБ.');
          content = Buffer.from(text);
          kind = /^https?:\/\/\S+$/i.test(text.trim()) ? 'link' : 'text';
          const title = text.trim().split(/\r?\n/, 1)[0].slice(0, 64).replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').replace(/[ .]+$/u, '');
          name = `${title && !reserved.test(title) ? title : 'Запись'}.txt`;
        } else throw Error('Буфер пуст: скопируйте текст, картинку или файл.');
        const hash = createHash('sha256').update(content).digest('hex');
        const existing = state.items.find(item => item.tabId === group.id && item.hash === hash && item.kind === kind && fs.existsSync(file(item)));
        if (existing) return [existing];
        const destination = available(directory, name);
        fs.writeFileSync(destination, content, { flag: 'wx' });
        changes.push({ undo: () => cleanup(destination), finish() {} });
        record(path.basename(destination), destination, kind, { hash, bytes: content.length, text: kind === 'media' ? '' : text });
      }
      save(state);
    } catch (error) {
      for (const change of changes.reverse()) {
        try { change.undo(); } catch { /* The contents are still available at their destination. */ }
      }
      throw error;
    }
    changes.forEach(change => change.finish());
    return added;
  }

  function update(id, tags) {
    const state = load(), item = chip(state, id);
    item.tags = String(tags || '').split(/[,#]/).map(tag => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 20);
    save(state);
  }

  function detach(state, item) {
    state.items = state.items.filter(entry => entry.id !== item.id);
    save(state);
    // Keep recovery consistent when the original file is removed after this operation.
    try { fs.copyFileSync(index(), `${index()}.bak`); } catch {}
  }

  function remove(id) {
    const state = load(), item = state.items.find(item => item.id === id);
    if (!item) return;
    const source = file(item);
    detach(state, item);
    cleanup(source);
  }

  function forget(id) {
    const state = load();
    const item = state.items.find(entry => entry.id === id);
    if (!item) return;
    detach(state, item);
  }

  function restore(item) {
    if (!item || !fs.existsSync(file(item))) return false;
    const state = load();
    if (state.items.some(entry => entry.id === item.id)) return true;
    const { _prevIndex, ...clean } = item;
    const pos = Number.isInteger(_prevIndex) ? Math.max(0, Math.min(state.items.length, _prevIndex)) : 0;
    state.items.splice(pos, 0, clean);
    save(state);
    return true;
  }

  function exportTo(id, destDirectory, { copy: retain = false } = {}) {
    const state = load(), item = chip(state, id), source = file(item);
    const directory = fs.realpathSync(destDirectory);
    if (sameTree(fs.realpathSync(dir()), directory) && !sameTree(path.join(fs.realpathSync(dir()), 'released'), directory)) {
      throw Error('Для переноса внутри хранилища выберите вкладку.');
    }
    const destination = available(directory, item.name, item.directory);
    if (retain) {
      try { copy(source, destination); } catch (error) { cleanup(destination); throw error; }
    } else {
      const change = transfer(source, destination);
      try { detach(state, item); } catch (error) { change.undo(); throw error; }
      change.finish();
    }
    return { ...item, path: destination };
  }

  function withdraw(id) {
    const item = chip(load(), id);
    const released = path.join(dir(), 'released', component(item.id));
    fs.mkdirSync(released, { recursive: true });
    return exportTo(id, released);
  }

  function move(id, before) {
    const state = load();
    const from = state.items.findIndex(item => item.id === id);
    const to = state.items.findIndex(item => item.id === before);
    if (from < 0 || to < 0 || from === to) return;
    const [item] = state.items.splice(from, 1);
    state.items.splice(state.items.findIndex(item => item.id === before), 0, item);
    save(state);
  }

  function tabName(name) {
    const label = component(String(name || '').trim().slice(0, 64));
    if (/^(released|inventory\.json(?:\.(?:tmp|bak))?)$/i.test(label)) throw Error('Это имя зарезервировано.');
    return label;
  }

  function createTab(name) {
    const state = load();
    const label = tabName(name);
    fs.mkdirSync(dir(), { recursive: true });
    for (const entry of state.tabs) fs.mkdirSync(path.join(dir(), component(entry.folder)), { recursive: true });
    const destination = available(dir(), label, true);
    const entry = { id: randomUUID(), name: label, folder: path.basename(destination) };
    fs.mkdirSync(destination);
    state.tabs.push(entry);
    try { save(state); } catch (error) { cleanup(destination); throw error; }
    return entry;
  }

  function renameTab(id, name) {
    const state = load(), entry = tab(state, id);
    const label = tabName(name);
    if (label === entry.name) return entry;
    const source = path.join(dir(), component(entry.folder));
    const destination = available(dir(), label, true);
    if (fs.existsSync(source)) fs.renameSync(source, destination);
    else fs.mkdirSync(destination, { recursive: true });
    for (const item of state.items) if (item.folder && item.tabId === id) item.folder = path.basename(destination);
    entry.name = label;
    entry.folder = path.basename(destination);
    try { save(state); } catch (error) { fs.renameSync(destination, source); throw error; }
    return entry;
  }

  function togglePin(id) {
    const state = load(), item = chip(state, id);
    item.pinned = !item.pinned;
    save(state);
    return Boolean(item.pinned);
  }

  function deleteTab(id) {
    const state = load();
    if (state.tabs.length <= 1) throw Error('Нельзя удалить последнюю папку.');
    const entry = tab(state, id);
    const fallback = state.tabs.find(candidate => candidate.id !== entry.id);
    const fallbackDir = path.join(dir(), component(fallback.folder));
    const sourceDir = path.join(dir(), component(entry.folder));
    fs.mkdirSync(fallbackDir, { recursive: true });
    const transfers = [];
    let movedCount = 0;
    try {
      for (const item of state.items) {
        if (item.tabId !== entry.id) continue;
        const source = file(item);
        const prev = { tabId: item.tabId, folder: item.folder, name: item.name, asset: item.asset };
        if (fs.existsSync(source)) {
          const destination = available(fallbackDir, item.name, item.directory);
          const change = transfer(source, destination);
          transfers.push({ change, item, prev });
          item.name = path.basename(destination);
          item.asset = path.basename(destination);
        } else {
          transfers.push({ change: null, item, prev });
        }
        item.tabId = fallback.id;
        item.folder = fallback.folder;
        movedCount += 1;
      }
      // Keep externally added files safe while ensuring the deleted folder can be removed.
      if (fs.existsSync(sourceDir)) for (const name of fs.readdirSync(sourceDir)) {
        const source = path.join(sourceDir, name);
        const destination = available(fallbackDir, name, fs.statSync(source).isDirectory());
        transfers.push({ change: transfer(source, destination), item: null, prev: null });
      }
      state.tabs = state.tabs.filter(candidate => candidate.id !== entry.id);
      save(state);
    } catch (error) {
      for (const { change, item, prev } of transfers.reverse()) {
        if (item) Object.assign(item, prev);
        try { change?.undo(); } catch { /* Leave files recoverable on disk. */ }
      }
      throw error;
    }
    transfers.forEach(({ change }) => change?.finish());
    const removeEmpty = attempts => {
      try { fs.rmdirSync(sourceDir); }
      catch (error) {
        if (error.code === 'ENOENT') return;
        if (attempts > 0) setTimeout(() => removeEmpty(attempts - 1), 250).unref?.();
      }
    };
    removeEmpty(4);
    return { fallbackTabId: fallback.id, movedCount };
  }

  function relocateChip(state, item, destination, fields) {
    const source = file(item);
    const change = transfer(source, destination);
    Object.assign(item, fields, { name: path.basename(destination), asset: path.basename(destination) });
    try { save(state); } catch (error) { change.undo(); throw error; }
    change.finish();
    return item;
  }

  function moveToTab(id, tabId) {
    const state = load(), item = chip(state, id), group = tab(state, tabId);
    if (item.tabId === group.id) return item;
    const folder = path.join(dir(), component(group.folder));
    fs.mkdirSync(folder, { recursive: true });
    return relocateChip(state, item, available(folder, item.name, item.directory), { folder: group.folder, tabId: group.id });
  }

  function rename(id, name) {
    const state = load(), item = chip(state, id);
    const label = component(String(name || '').trim());
    if (label === item.name) return item;
    return relocateChip(state, item, available(path.dirname(file(item)), label, item.directory));
  }

  function relocate(destinationRoot) {
    const source = path.resolve(dir()), destination = path.resolve(destinationRoot);
    if (path.relative(source, destination) === '') return destination;
    if (sameTree(source, destination) || sameTree(destination, source)) throw Error('Выберите отдельную папку для хранилища.');
    if (fs.existsSync(destination) && fs.readdirSync(destination).length) throw Error('В выбранном хранилище уже есть файлы.');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const staging = path.join(path.dirname(destination), `.capri-storage-${randomUUID()}`);
    try {
      if (fs.existsSync(source)) copy(source, staging);
      else fs.mkdirSync(staging);
      if (fs.existsSync(destination)) fs.rmdirSync(destination);
      fs.renameSync(staging, destination);
    } catch (error) { cleanup(staging); throw error; }
    return destination;
  }

  return { load, add, update, remove, forget, restore, withdraw, move, file, createTab, renameTab, deleteTab, togglePin, moveToTab, rename, exportTo, relocate, root: dir,
    setWatch: watch => save({ ...load(), watch: watch === true, watchExplicit: true }) };
}

module.exports = { createBackpackStore };
