'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

function createBackpackStore(dir) {
  const index = () => path.join(dir(), 'inventory.json');
  function load() {
    const file = index();
    for (const candidate of [file, `${file}.bak`]) {
      if (!fs.existsSync(candidate)) continue;
      try {
        const state = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (!Array.isArray(state.items)) throw Error('Invalid inventory');
        return state;
      } catch { /* Try the last committed copy. */ }
    }
    if (fs.existsSync(file) || fs.existsSync(`${file}.bak`)) throw Error('Не удалось прочитать рюкзак. Файлы сохранены на диске.');
    return { items: [], watch: true };
  }
  function save(state) {
    fs.mkdirSync(dir(), { recursive: true });
    const file = index(), temp = `${file}.tmp`;
    const fd = fs.openSync(temp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(state, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    // Back up only a valid index, including after recovering from a torn write.
    try { const old = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(old.items)) fs.copyFileSync(file, `${file}.bak`); } catch {}
    fs.renameSync(temp, file);
    return state;
  }
  function file(item) {
    if (!item || path.basename(item.asset) !== item.asset) throw Error('Некорректный чип.');
    return path.join(dir(), item.asset);
  }
  function add({ text, files, png } = {}) {
    const state = load(), added = [];
    const put = (content, name, kind, source = '') => {
      const hash = createHash('sha256').update(content).digest('hex');
      const existing = state.items.find(item => item.hash === hash && item.name === name);
      if (existing) { added.push(existing); return; }
      const id = randomUUID(), asset = id + path.extname(name);
      fs.mkdirSync(dir(), { recursive: true });
      fs.writeFileSync(path.join(dir(), asset), content);
      const item = { id, asset, name, kind, text: kind === 'text' || kind === 'link' ? String(text) : '', source, hash, tags: [], created: Date.now(), bytes: content.length };
      state.items.unshift(item); added.push(item);
    };
    if (Array.isArray(files) && files.length) {
      if (files.length > 100) throw Error('За раз можно записать до 100 файлов.');
      // Validate the batch before copying; originals are never moved or removed.
      const checked = files.map(value => {
        if (typeof value !== 'string' || !path.isAbsolute(value)) throw Error('Нужен полный путь к файлу.');
        const stat = fs.statSync(value);
        if (!stat.isFile()) throw Error('Папку сначала упакуйте в архив.');
        if (stat.size > 100 * 1024 * 1024) throw Error('Размер одного чипа — до 100 МБ.');
        return value;
      });
      for (const source of checked) put(fs.readFileSync(source), path.basename(source), /\.(png|jpe?g|gif|webp|bmp|avif|heic|svg|ico|tiff?|mp4|webm|mov|mkv|avi|wmv|flv|m4v)$/i.test(source) ? 'media' : 'file', source);
    } else if (png?.length) {
      if (png.length > 100 * 1024 * 1024) throw Error('Картинка слишком большая.');
      put(png, 'Буфер.png', 'media');
    } else if (typeof text === 'string' && text.trim()) {
      if (Buffer.byteLength(text) > 2 * 1024 * 1024) throw Error('Текст чипа — до 2 МБ.');
      put(Buffer.from(text), /^https?:\/\/\S+$/i.test(text.trim()) ? 'Ссылка.txt' : 'Запись.txt', /^https?:\/\/\S+$/i.test(text.trim()) ? 'link' : 'text');
    } else throw Error('Буфер пуст: скопируйте текст, картинку или файл.');
    save(state);
    return added;
  }
  function update(id, tags) {
    const state = load(), item = state.items.find(item => item.id === id);
    if (!item) throw Error('Чип не найден.');
    item.tags = String(tags || '').split(/[,#]/).map(tag => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 20);
    save(state);
  }
  function remove(id) {
    const state = load(), item = state.items.find(item => item.id === id);
    if (!item) return;
    state.items = state.items.filter(item => item.id !== id);
    save(state);
    // The previous index must not resurrect a deleted chip after recovery.
    fs.copyFileSync(index(), `${index()}.bak`);
    fs.rmSync(file(item), { force: true });
    fs.rmSync(`${file(item)}.thumb.jpg`, { force: true });
  }
  function withdraw(id) {
    const state = load(), item = state.items.find(entry => entry.id === id);
    if (!item) throw Error('Чип не найден.');
    const released = path.join(dir(), 'released', item.id);
    fs.mkdirSync(released, { recursive: true });
    const destination = path.join(released, item.name);
    fs.copyFileSync(file(item), destination);
    state.items = state.items.filter(entry => entry.id !== id);
    save(state);
    fs.copyFileSync(index(), `${index()}.bak`);
    fs.rmSync(file(item), { force: true });
    fs.rmSync(`${file(item)}.thumb.jpg`, { force: true });
    return { ...item, path: destination };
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
  return { load, add, update, remove, withdraw, move, file, setWatch: watch => save({ ...load(), watch: watch === true, watchExplicit: true }) };
}
module.exports = { createBackpackStore };
