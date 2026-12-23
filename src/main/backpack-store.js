'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { isMainThread } = require('node:worker_threads');

const mainTab = { id: 'main', name: 'Capri-chip', folder: '' };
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

function folderPath(value) {
  if (value === '') return '';
  if (typeof value !== 'string' || !value) throw Error('Некорректная папка.');
  return value.split(/[\\/]/).map(component).join(path.sep);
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

const webUrl = /^https?:\/\/[^\s]+$/i;
const shortcutContent = url => Buffer.from(`[InternetShortcut]\r\nURL=${url}\r\n`);

function shortcutUrl(file) {
  if (!/\.url$/i.test(file)) return '';
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 64*1024) return '';
    const bytes=fs.readFileSync(file);
    const text=bytes[0]===0xff && bytes[1]===0xfe ? bytes.toString('utf16le') : bytes.toString('utf8');
    if (!/^\[InternetShortcut\]/im.test(text.replace(/^\uFEFF/,''))) return '';
    const url=text.match(/^URL=([^\r\n]+)$/im)?.[1]?.trim();
    return webUrl.test(url||'') ? url : '';
  } catch { return ''; }
}

function renameForTransfer(source, destination) {
  const retries = isMainThread ? 0 : 3;
  for (let attempt = 0; ; attempt++) {
    try { fs.renameSync(source, destination); return; }
    catch (error) {
      if (error.code !== 'EBUSY') throw error;
      if (attempt === retries) {
        throw new Error(`«${path.basename(source)}» занят другой программой. Закройте файл или добавьте его копию в хранилище.`, { cause: error });
      }
      // Only wait on the transfer worker, so a short file lock cannot freeze the window.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120 * (attempt + 1));
    }
  }
}

// Keep the previous path recoverable until the inventory has been saved.
function transfer(source, destination) {
  try {
    renameForTransfer(source, destination);
    return { undo: () => fs.renameSync(destination, source), finish() {} };
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
  }
  const staging = path.join(path.dirname(source), `.capri-transfer-${randomUUID()}`);
  try {
    copy(source, destination);
    renameForTransfer(source, staging);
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
    fs.mkdirSync(root, {recursive:true});
    const tabs = (state?.tabs || []).map(group=>({...group}));
    const items = (state?.items || []).map(item=>({...item}));
    let changed = !state;
    let rootTab = tabs.find(group=>group.id==='main');
    if (rootTab?.folder) {
      // Retain the former default folder and all file paths during the root migration.
      let previous = tabs.find(group=>group.id!=='main' && group.folder===rootTab.folder);
      if (!previous) {
        previous = {...rootTab,id:randomUUID(),parentId:null};
        tabs.push(previous);
      }
      for (const item of items) if (!item.tabId || item.tabId==='main') {
        item.tabId = previous.id;
        item.folder = item.folder || previous.folder;
      }
      for (const group of tabs) if(group.parentId==='main')group.parentId=null;
      rootTab.folder='';
      changed=true;
    }
    if (!rootTab) {
      rootTab={...mainTab};
      tabs.unshift(rootTab);
      changed=true;
    }
    const rootName = path.basename(path.resolve(root));
    if (rootTab.name!==rootName) {rootTab.name=rootName;changed=true;}
    const internal = name => ignoredEntry.test(name) || /^(?:inventory\.json(?:\.(?:tmp|bak))?|released)$/i.test(name);
    const rootEntries = fs.readdirSync(root,{withFileTypes:true});
    const registered = new Set(tabs.filter(group=>group.folder).map(group=>folderPath(group.folder).toLowerCase()));
    const directoryItems = new Set(items.filter(item=>item.directory && !item.folder && !item.linkedPath).map(item=>item.asset.toLowerCase()));
    for (const entry of rootEntries) {
      if (!entry.isDirectory() || internal(entry.name) || registered.has(entry.name.toLowerCase()) || directoryItems.has(entry.name.toLowerCase())) continue;
      tabs.push({id:randomUUID(),name:entry.name,folder:entry.name,parentId:null});
      registered.add(entry.name.toLowerCase());
      changed=true;
    }
    const present = items.filter(item => {
      try {
        const group = tabs.find(group => group.id === item.tabId);
        if (item.linkedPath !== group?.linkedPath) return false;
        const stat = fs.lstatSync(file(item));
        const bytes = stat.isDirectory() ? 0 : stat.size;
        if (item.bytes !== bytes) { item.bytes = bytes; changed = true; }
        return true;
      } catch { return false; }
    });
    changed ||= present.length!==items.length;
    for (const group of tabs) {
      let folder, entries;
      try {
        folder = directoryFor(group);
        entries = fs.readdirSync(folder, { withFileTypes: true });
      } catch (error) {
        if (group.linkedPath || error.code === 'ENOENT') continue;
        throw error;
      }
      const known = new Set(present.filter(item=>(item.tabId||'main')===group.id).map(item=>item.asset.toLowerCase()));
      for (const entry of entries) {
        if (group.linkedPath && entry.isSymbolicLink()) continue;
        if (ignoredEntry.test(entry.name) || (group.id === 'main' && internal(entry.name))) continue;
        if (group.id === 'main' && registered.has(entry.name.toLowerCase())) continue;
        if (isIgnoredPath?.(path.join(folder,entry.name))) continue;
        if (known.has(entry.name.toLowerCase()) || !entry.isFile() && !entry.isDirectory() && !entry.isSymbolicLink()) continue;
        const source = path.join(folder,entry.name), stat=fs.lstatSync(source);
        present.push({id:randomUUID(),name:entry.name,asset:entry.name,
          kind:entry.isFile()&&media.test(entry.name)?'media':'file',
          tabId:group.id,folder:group.folder,linkedPath:group.linkedPath,directory:entry.isDirectory(),
          source,bytes:entry.isDirectory()?0:stat.size,text:'',tags:[],created:stat.birthtimeMs||Date.now()});
        changed=true;
      }
    }
    const migrations=[];
    try {
      for (const item of present) {
        if (item.linkedPath || item.directory || (!/\.url$/i.test(item.name) && item.kind!=='link')) continue;
        const source=file(item);
        if (/\.url$/i.test(item.name)) {
          const url=shortcutUrl(source);
          if (url) {
            const hash=createHash('sha256').update(shortcutContent(url)).digest('hex');
            if(item.kind!=='link'||item.text!==url||item.hash!==hash){Object.assign(item,{kind:'link',text:url,hash});changed=true;}
          }
          continue;
        }
        if (item.kind!=='link' || !/\.txt$/i.test(item.name) || !webUrl.test(item.text?.trim()||'')) continue;
        let url;
        try {
          const stat=fs.lstatSync(source);
          if(!stat.isFile()||stat.size>64*1024)continue;
          url=fs.readFileSync(source,'utf8').trim();
        }catch(error){if(error.code==='ENOENT')continue;throw error;}
        if(!webUrl.test(url))continue;
        const destination=available(path.dirname(source),path.basename(item.name,path.extname(item.name))+'.url');
        const staging=path.join(path.dirname(source),`.capri-transfer-${randomUUID()}`);
        const content=shortcutContent(url);
        fs.writeFileSync(destination,content,{flag:'wx'});
        try {fs.renameSync(source,staging);} catch(error){cleanup(destination);throw error;}
        migrations.push({source,staging,destination});
        Object.assign(item,{name:path.basename(destination),asset:path.basename(destination),text:url,bytes:content.length,hash:createHash('sha256').update(content).digest('hex')});
        changed=true;
      }
      if (changed) state=save({...state,tabs,items:present});
    } catch (error) {
      for (const {source,staging,destination} of migrations.reverse()) {
        try {fs.renameSync(staging,source);cleanup(destination);} catch { /* Both copies remain recoverable. */ }
      }
      throw error;
    }
    for (const {staging} of migrations) cleanup(staging);
    return {watch:false,...state,tabs,items:present.map(item=>({tabId:'main',...item}))};
  }

  function directoryFor(group) {
    if (!group.linkedPath) return path.join(dir(), folderPath(group.folder || ''));
    const target = group.linkedPath;
    try {
      if (path.isAbsolute(target) && path.relative(target, fs.realpathSync(target)) === '' &&
          fs.lstatSync(target).isDirectory()) return target;
    } catch { /* The external folder can be offline. */ }
    throw Error('Папка по ссылке недоступна.');
  }

  function file(item) {
    if (!item) throw Error('Некорректный чип.');
    const target = path.join(directoryFor(item), component(item.asset));
    if (item.linkedPath && fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw Error('Ссылка на другой файл недоступна внутри подключённой папки.');
    }
    return target;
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

  function addShortcuts(files, tabId, writeShortcut) {
    const group = tab(load(), tabId);
    const directory = directoryFor(group);
    fs.mkdirSync(directory, { recursive: true });
    const created = [];
    try {
      for (const target of new Set(files)) {
        if (!fs.statSync(target).isFile()) throw Error('Выберите файл.');
        const shortcut = available(directory, path.basename(target).slice(0, 240) + '.lnk');
        if (!writeShortcut(shortcut, 'create', { target, cwd: path.dirname(target) })) {
          throw Error('Не удалось создать ссылку на файл.');
        }
        created.push(shortcut);
      }
    } catch (error) {
      for (const shortcut of created) fs.rmSync(shortcut, { force: true });
      throw error;
    }
    return created;
  }

  function add({ text, files, png, tabId, move = false } = {}) {
    const state = load();
    // Imports can outlive the selected tab (for example, a tab is deleted
    // while a file dialog is open). Put those files in the main tab.
    const group = state.tabs.find(entry => entry.id === tabId) || tab(state);
    const directory = directoryFor(group);
    const added = [];
    const changes = [];
    const record = (name, destination, kind, extra) => {
      const item = { id: randomUUID(), name, asset: path.basename(destination), kind, tabId: group.id, folder: group.folder, linkedPath: group.linkedPath,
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
          if (sameTree(physical, root) || sameTree(physical, directory)) throw Error('Нельзя положить в чип папку, содержащую его хранилище, даже если добавить её как архив.');
          if (group.linkedPath && stat.isSymbolicLink()) throw Error('Выберите исходный файл вместо символической ссылки.');
          if (move && (sameTree(root, physical) || sameTree(dir(), source) ||
              path.relative(path.dirname(source), directory) === '')) {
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
          const url=shortcutUrl(destination);
          record(path.basename(destination), destination, url ? 'link' : !stat.isDirectory() && media.test(name) ? 'media' : 'file', {
            directory: stat.isDirectory(), source, bytes: stat.isDirectory() ? 0 : stat.size,text:url,
            ...(url?{hash:createHash('sha256').update(shortcutContent(url)).digest('hex')}:{})
          });
        }
      } else {
        let content, name, kind;
        if (png?.length) {
          if (png.length > 100 * 1024 * 1024) throw Error('Картинка слишком большая.');
          content = png; name = 'Буфер.png'; kind = 'media';
        } else if (typeof text === 'string' && text.trim()) {
          if (Buffer.byteLength(text) > 2 * 1024 * 1024) throw Error('Текст чипа — до 2 МБ.');
          kind = /^https?:\/\/\S+$/i.test(text.trim()) ? 'link' : 'text';
          content = kind === 'link' ? shortcutContent(text.trim()) : Buffer.from(text);
          const title = text.trim().split(/\r?\n/, 1)[0].slice(0, 64).replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').replace(/[ .]+$/u, '');
          name = kind === 'link' ? `${title && !reserved.test(title) ? title : 'Ссылка'}.url` : `${title && !reserved.test(title) ? title : 'Запись'}.txt`;
        } else throw Error('Буфер пуст: скопируйте текст, картинку или файл.');
        const hash = createHash('sha256').update(content).digest('hex');
        const existing = state.items.find(item => item.tabId === group.id && item.hash === hash && item.kind === kind && fs.existsSync(file(item)));
        if (existing) return [existing];
        const destination = available(directory, name);
        fs.writeFileSync(destination, content, { flag: 'wx' });
        changes.push({ undo: () => cleanup(destination), finish() {} });
        record(path.basename(destination), destination, kind, { hash, bytes: content.length, text: kind === 'link' ? text.trim() : kind === 'media' ? '' : text });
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

  function textFile(item) {
    if (item.directory || !/\.(?:txt|md|log|csv|json|ya?ml|ini|xml|toml)$/i.test(item.name)) {
      throw Error('Этот файл нельзя редактировать как текст.');
    }
    const target = file(item);
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) throw Error('Редактор открывает текстовые файлы до 2 МБ.');
    const base = item.linkedPath ? directoryFor(item) : fs.realpathSync(dir());
    if (!sameTree(base, fs.realpathSync(target))) throw Error('Файл находится за пределами выбранной папки.');
    return target;
  }

  function readText(id) {
    const item = chip(load(), id);
    return new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(textFile(item)));
  }

  function writeText(id, text) {
    if (typeof text !== 'string' || Buffer.byteLength(text) > 2 * 1024 * 1024) throw Error('Текст должен быть не больше 2 МБ.');
    const state = load(), item = chip(state,id), target = textFile(item);
    const previous = fs.readFileSync(target);
    const contents = Buffer.from(text);
    const temp = path.join(path.dirname(target), '.capri-transfer-' + randomUUID());
    try {
      fs.writeFileSync(temp, contents, { flag: 'wx' });
      fs.renameSync(temp,target);
      item.bytes = contents.length;
      item.hash = createHash('sha256').update(contents).digest('hex');
      if (item.kind === 'text' || item.kind === 'link') {
        item.text = text;
        item.kind = /^https?:\/\/\S+$/i.test(text.trim()) ? 'link' : 'text';
      }
      try { save(state); } catch (error) {
        fs.writeFileSync(temp,previous,{flag:'wx'});
        fs.renameSync(temp,target);
        throw error;
      }
    } finally { cleanup(temp); }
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
    return exportMany([id],destDirectory,{copy:retain})[0];
  }

  function exportMany(ids,destDirectory,{copy:retain=false}={}) {
    const state=load(),items=[...new Set(ids)].map(id=>chip(state,id));
    const directory = fs.realpathSync(destDirectory);
    if (sameTree(fs.realpathSync(dir()), directory) && !sameTree(path.join(fs.realpathSync(dir()), 'released'), directory)) {
      throw Error('Для переноса внутри хранилища выберите вкладку.');
    }
    const changes=[],outputs=[];
    try {
      for(const item of items){
        const source=file(item),destination=available(directory,item.name,item.directory);
        if(retain){
          changes.push({undo:()=>cleanup(destination),finish(){}});
          copy(source,destination);
        }else changes.push(transfer(source,destination));
        outputs.push({...item,path:destination});
      }
      if(!retain){
        const moved=new Set(items.map(item=>item.id));
        state.items=state.items.filter(item=>!moved.has(item.id));
        save(state);
        try {fs.copyFileSync(index(),`${index()}.bak`);} catch {}
      }
    }catch(error){
      for(const change of changes.reverse())try{change.undo();}catch{/* Preserve recoverable data. */}
      throw error;
    }
    changes.forEach(change=>change.finish());
    return outputs;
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
    if (from < 0 || (before != null && to < 0) || from === to) return;
    const [item] = state.items.splice(from, 1);
    state.items.splice(before == null ? state.items.length : state.items.findIndex(item => item.id === before), 0, item);
    save(state);
  }

  function reorderTab(id, before) {
    const state = load();
    const from = state.tabs.findIndex(tab => tab.id === id);
    if (from < 0 || id === before || (before != null && !state.tabs.some(tab => tab.id === before))) return;
    const [tab] = state.tabs.splice(from, 1);
    state.tabs.splice(before == null ? state.tabs.length : state.tabs.findIndex(tab => tab.id === before), 0, tab);
    save(state);
  }

  function tabName(name) {
    const label = component(String(name || '').trim().slice(0, 64));
    if (/^(released|inventory\.json(?:\.(?:tmp|bak))?)$/i.test(label)) throw Error('Это имя зарезервировано.');
    return label;
  }

  function createTab(name, parentId = null) {
    if (parentId) throw Error("В инвентаре нельзя создавать вложенные папки.");
    const state = load();
    if (parentId) tab(state, parentId);
    const label = tabName(name);
    fs.mkdirSync(dir(), { recursive: true });
    for (const entry of state.tabs) fs.mkdirSync(path.join(dir(), folderPath(entry.folder)), { recursive: true });
    const parentFolder = parentId ? path.join(dir(), folderPath(tab(state, parentId).folder)) : dir();
    fs.mkdirSync(parentFolder, { recursive: true });
    const destination = available(parentFolder, label, true);
    const entry = { id: randomUUID(), name: label, folder: path.relative(dir(), destination), parentId };
    fs.mkdirSync(destination);
    state.tabs.push(entry);
    try { save(state); } catch (error) { cleanup(destination); throw error; }
    return entry;
  }

  function linkFolder(sourcePath) {
    if (!path.isAbsolute(sourcePath) || !fs.statSync(sourcePath).isDirectory()) throw Error('Выберите папку.');
    const linkedPath = fs.realpathSync(sourcePath);
    const state = load();
    const storage = fs.realpathSync(dir());
    if (sameTree(storage, linkedPath) || sameTree(linkedPath, storage)) {
      throw Error('Выберите папку за пределами хранилища.');
    }
    const existing = state.tabs.find(group => group.linkedPath && path.relative(group.linkedPath, linkedPath) === '');
    if (existing) return existing;
    const entry = { id: randomUUID(), name: path.basename(linkedPath) || linkedPath, folder: '', linkedPath, parentId: null };
    state.tabs.push(entry);
    save(state);
    return entry;
  }

  function importFolder(sourcePath) {
    if (typeof sourcePath !== 'string' || !path.isAbsolute(sourcePath)) throw Error('Нужен полный путь к папке.');
    const source = path.resolve(sourcePath);
    const sourceStat = fs.lstatSync(source);
    if (!sourceStat.isDirectory() || sourceStat.isSymbolicLink()) throw Error('Выберите обычную папку.');
    const sourceReal = fs.realpathSync(source);
    const storage = path.resolve(dir());
    const storageReal = fs.existsSync(storage) ? fs.realpathSync(storage) : storage;
    if (sameTree(sourceReal, storageReal) || sameTree(storageReal, sourceReal)) throw Error('Нельзя импортировать папку хранилища или её родительскую папку.');

    const state = load();
    const linked = state.tabs.find(entry => entry.linkedPath && path.relative(entry.linkedPath, sourceReal) === '');
    if (linked) return linked;
    for (const entry of state.tabs) fs.mkdirSync(path.join(storage, folderPath(entry.folder)), { recursive: true });
    const label = tabName(path.basename(source));
    const destination = available(storage, label, true);
    const entry = { id: randomUUID(), name: path.basename(destination), folder: path.relative(storage, destination), parentId: null };
    const change = transfer(source, destination);
    state.tabs.push(entry);
    try { save(state); } catch (error) { state.tabs.pop(); change.undo(); throw error; }
    change.finish();
    return entry;
  }

  function renameTab(id, name) {
    if (id==='main') throw Error('Корень хранилища нельзя переименовать.');
    const state = load(), entry = tab(state, id);
    const label = tabName(name);
    if (label === entry.name) return entry;
    if (entry.linkedPath) {
      entry.name = label;
      save(state);
      return entry;
    }
    const source = path.join(dir(), folderPath(entry.folder));
    const parentFolder = entry.parentId ? path.join(dir(), folderPath(tab(state, entry.parentId).folder)) : dir();
    const destination = available(parentFolder, label, true);
    if (fs.existsSync(source)) fs.renameSync(source, destination);
    else fs.mkdirSync(destination, { recursive: true });
    const oldRelative = folderPath(entry.folder), newRelative = path.relative(dir(), destination);
    for (const child of state.tabs) if (child.id !== id && child.folder.startsWith(oldRelative + path.sep)) child.folder = path.join(newRelative, child.folder.slice(oldRelative.length + 1));
    for (const item of state.items) if (item.folder && item.folder.startsWith(oldRelative)) item.folder = path.join(newRelative, item.folder.slice(oldRelative.length).replace(/^[/\\]/, ''));
    entry.name = label;
    entry.folder = newRelative;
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
    if (id==='main') throw Error('Нельзя удалить последнюю корневую папку.');
    const state = load();
    if (state.tabs.length <= 1) throw Error('Нельзя удалить последнюю папку.');
    const entry = tab(state, id);
    const fallback = tab(state,'main');
    if (entry.linkedPath) {
      state.tabs = state.tabs.filter(group => group.id !== id);
      state.items = state.items.filter(item => item.tabId !== id);
      save(state);
      return { fallbackTabId: fallback.id, movedCount: 0 };
    }
    for (const child of state.tabs) if (child.parentId === entry.id) child.parentId = entry.parentId || null;
    const fallbackDir = path.join(dir(), folderPath(fallback.folder));
    const sourceDir = path.join(dir(), folderPath(entry.folder));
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
    return moveManyToTab([id],tabId)[0];
  }

  function moveManyToTab(ids,tabId){
    const state=load(),items=[...new Set(ids)].map(id=>chip(state,id)),group=tab(state,tabId);
    const folder = directoryFor(group);
    fs.mkdirSync(folder, { recursive: true });
    const changes=[];
    try{
      for(const item of items){
        if(item.tabId===group.id)continue;
        const source = file(item);
        if (path.relative(path.dirname(source), folder) === '') continue;
        if (item.directory && sameTree(source, folder)) throw Error('Нельзя перенести папку в неё саму.');
        const destination=available(folder,item.name,item.directory);
        changes.push(transfer(source,destination));
        Object.assign(item,{folder:group.folder,linkedPath:group.linkedPath,tabId:group.id,name:path.basename(destination),asset:path.basename(destination)});
      }
      if(changes.length)save(state);
    }catch(error){
      for(const change of changes.reverse())try{change.undo();}catch{/* Preserve recoverable data. */}
      throw error;
    }
    changes.forEach(change=>change.finish());
    return items;
  }

  function moveTab(id, parentId = null) {
    if (id==='main') throw Error('Корень хранилища нельзя переместить.');
    if (parentId) throw Error("В инвентаре нельзя создавать вложенные папки.");
    const state = load(), entry = tab(state, id);
    if (entry.linkedPath) return entry;
    if (parentId) tab(state, parentId);
    let cursor = parentId;
    while (cursor) {
      if (cursor === id) throw Error('Нельзя вложить папку в саму себя.');
      cursor = tab(state, cursor).parentId || null;
    }
    if (parentId === id || (parentId && sameTree(path.join(dir(), folderPath(entry.folder)), path.join(dir(), folderPath(tab(state, parentId).folder))))) {
      if (parentId && sameTree(path.join(dir(), folderPath(entry.folder)), path.join(dir(), folderPath(tab(state, parentId).folder)))) throw Error('Нельзя вложить папку в её потомка.');
    }
    const oldRelative = folderPath(entry.folder);
    const parentFolder = parentId ? path.join(dir(), folderPath(tab(state, parentId).folder)) : dir();
    const destination = available(parentFolder, entry.name, true);
    const source = path.join(dir(), oldRelative);
    const change = fs.existsSync(source) ? transfer(source, destination) : null;
    const newRelative = path.relative(dir(), destination);
    entry.parentId = parentId;
    entry.folder = newRelative;
    for (const child of state.tabs) if (child.id !== id && child.folder.startsWith(oldRelative + path.sep)) child.folder = path.join(newRelative, child.folder.slice(oldRelative.length + 1));
    for (const item of state.items) if (item.folder && (item.folder === oldRelative || item.folder.startsWith(oldRelative + path.sep))) item.folder = path.join(newRelative, item.folder.slice(oldRelative.length).replace(/^[/\\]/, ''));
    try { save(state); } catch (error) { change?.undo(); throw error; }
    change?.finish();
    return entry;
  }

  function rename(id, name) {
    const state = load(), item = chip(state, id);
    const label = component(String(name || '').trim());
    if (!item.folder && /^(?:inventory\.json(?:\.(?:tmp|bak))?|released)$/i.test(label)) throw Error('Это имя зарезервировано.');
    if (label === item.name) return item;
    return relocateChip(state, item, available(path.dirname(file(item)), label, item.directory));
  }

  function relocate(destinationRoot) {
    const source = path.resolve(dir()), destination = path.resolve(destinationRoot);
    if (path.relative(source, destination) === '') return destination;
    if (sameTree(source, destination) || sameTree(destination, source)) throw Error('Выберите отдельную папку для хранилища.');
    if (load().tabs.some(group => group.linkedPath &&
        (sameTree(group.linkedPath, destination) || sameTree(destination, group.linkedPath)))) {
      throw Error('Путь хранилища не должен пересекаться с подключённой папкой.');
    }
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

  return { load, add, addShortcuts, linkFolder, directoryFor, readText, writeText, update, remove, forget, restore, withdraw, move, reorderTab, file, createTab, importFolder, renameTab, deleteTab, togglePin, moveToTab, moveManyToTab, moveTab, rename, exportTo,exportMany, relocate, root: dir,
    setWatch: watch => save({ ...load(), watch: watch === true, watchExplicit: true }) };
}

module.exports = { createBackpackStore };
