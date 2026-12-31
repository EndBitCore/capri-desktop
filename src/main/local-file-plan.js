'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const folders = new Set(['home','desktop','downloads','documents','pictures','music','videos','recent']);
const aliases = new Map([
  ['рабочий стол','desktop'], ['загрузки','downloads'], ['документы','documents'],
  ['изображения','pictures'], ['картинки','pictures'], ['музыка','music'], ['видео','videos']
]);
const key = s => String(s).normalize('NFC').toLowerCase();
const validName = s => typeof s === 'string' && s.length > 0 && s.length <= 255 &&
  s !== '.' && s !== '..' && !/[<>:"/\\|?*\x00-\x1f]/.test(s) &&
  !/[. ]$/.test(s) && !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(s);
const same = (a,b) => a.dev === b.dev && a.ino === b.ino;
const unchanged = (a,b) => same(a,b) && a.size === b.size && a.mtimeMs === b.mtimeMs;
const cap = 20;
const maxBytes = 256 * 1024 * 1024;
function fail(message) { throw new Error(message); }
function explain(e) {
  if (e.code) return ({ENOENT:'Файл или папка не найдены.', EACCES:'Нет доступа.', EPERM:'Нет доступа.', EEXIST:'Назначение уже существует.', ENOSPC:'Недостаточно места.'})[e.code] || 'Ошибка файловой системы (' + e.code + ').';
  return e.message || 'Не удалось выполнить операцию.';
}
function summary(items, format = x => x) {
  const lines = items.slice(0,cap).map(format);
  if (items.length > cap) lines.push('… Показано ' + cap + ' из ' + items.length + '.');
  return lines.join('\n');
}
function classify(metadata) {
  const target = typeof metadata === 'string' ? metadata : metadata?.target || metadata?.url || '';
  const evidence = String(target).replace(/\\/g,'/').toLowerCase();
  if (/^steam:\/\/rungameid\/\d+\/?$/i.test(evidence)) return 'Игры';
  if (!/^[a-z]:\/.*\.exe$/i.test(evidence)) return null;
  if (/\/steamapps\/common\/|\/epic games\/(?!launcher\/)|\/gog galaxy\/games\/|\/gog games\//i.test(evidence)) return 'Игры';
  if (/\/(?:program files(?: \(x86\))?|windows\/system32|windows\/syswow64)\//i.test(evidence) && /\.exe$/i.test(evidence)) return 'Программы';
  return null;
}
async function hashHandle(handle) {
  const hash = crypto.createHash('sha256'), buffer = Buffer.alloc(65536);
  let pos = 0;
  while (true) {
    const {bytesRead} = await handle.read(buffer,0,buffer.length,pos);
    if (!bytesRead) break;
    pos += bytesRead;
    if (pos > maxBytes) fail('Файл превышает лимит 256 МБ.');
    hash.update(buffer.subarray(0,bytesRead));
  }
  return hash.digest('hex');
}
function createFilePlanner({getPath,resolveShortcuts,ttl = 120000,journal} = {}) {
  if (typeof getPath !== 'function') throw new TypeError('getPath is required');
  const plans = new Map();
  let last = [];
  async function saveUndo(moves) {
    last = moves;
    if (!journal) return;
    const temporary = journal + '.tmp';
    await fs.writeFile(temporary, JSON.stringify(moves));
    await fs.rename(temporary, journal);
  }
  async function undoPlan() {
    if (journal) {
      try { last = JSON.parse(await fs.readFile(journal, 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (!last.length) return {ok:false,text:'Нет сохранённых переносов для отмены.'};
    const moves = [];
    for (const entry of last) {
      await checkDir(path.dirname(entry.file), entry.rootStat);
      await checkDir(path.dirname(entry.dest), entry.destStat);
      const stat = await fs.lstat(entry.file);
      if (!stat.isFile() || !unchanged(stat,entry.stat)) fail('Файл изменился. Отмена остановлена.');
      await freeDestination(path.dirname(entry.dest), path.basename(entry.dest));
      moves.push({...entry,stat});
    }
    return remember(moves, 'Вернуть файлов: ' + moves.length + '?\n' + summary(moves, m=>m.file+' → '+m.dest), true);
  }
  async function directory(value) {
    value = aliases.get(key(value)) || (typeof value === 'string' && folders.has(value.toLowerCase()) ? value.toLowerCase() : value);
    const raw = folders.has(value) ? await getPath(value) : value;
    if (typeof raw !== 'string' || !path.isAbsolute(raw)) fail('Укажите абсолютный путь или известную папку.');
    const real = await fs.realpath(raw);
    if (!(await fs.stat(real)).isDirectory()) fail('Укажите существующую папку.');
    return real;
  }
  async function checkDir(dir, expected) {
    const stat = await fs.lstat(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink() || await fs.realpath(dir) !== dir ||
        (expected && !same(stat,expected))) fail('Папка изменилась или содержит перенаправление.');
    return stat;
  }
  async function entries(dir) {
    return (await fs.readdir(dir,{withFileTypes:true})).filter(e => e.isFile() || e.isDirectory())
      .sort((a,b) => a.name.localeCompare(b.name));
  }
  async function locate(dir,name) {
    if (!validName(name)) fail('Укажите точное допустимое имя файла.');
    const matches = (await entries(dir)).filter(e => key(e.name) === key(name));
    if (matches.length !== 1) fail(matches.length ? 'Имя файла неоднозначно.' : 'Файл не найден.');
    const file = path.join(dir,matches[0].name), stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) fail('Можно перемещать только обычные файлы.');
    if (stat.size > maxBytes) fail('Файл превышает лимит 256 МБ.');
    return {file,stat};
  }
  async function searchText(dir,name,needle) {
    const {file,stat} = await locate(dir,name);
    if (stat.size > 8*1024*1024) fail('Для поиска выбери текстовый файл до 8 МБ.');
    const handle = await fs.open(file,'r');
    let data;
    try {
      if (!unchanged(await handle.stat(),stat)) fail('Файл изменился.');
      data = await handle.readFile();
    } finally { await handle.close(); }
    let content;
    try {
      const encoding = data[0]===255 && data[1]===254 ? 'utf-16le' :
        data[0]===254 && data[1]===255 ? 'utf-16be' : 'utf-8';
      content = new TextDecoder(encoding,{fatal:true}).decode(data);
    } catch { fail('Выбери текстовый файл в UTF-8 или UTF-16 с BOM.'); }
    if (content.includes('\0')) fail('Выбери текстовый файл.');
    const query = needle.toLowerCase();
    const lines = [];
    let count = 0, number = 0;
    for (const match of content.matchAll(/[^\r\n]*(?:\r\n|[\r\n]|$)/g)) {
      number++;
      const line = match[0].trimEnd();
      const index = line.toLowerCase().indexOf(query);
      if (index < 0) continue;
      count++;
      if (lines.length < 10) {
        const start = Math.max(0,index-50);
        const end = index+query.length+70;
        lines.push(number+' · '+(start?'…':'')+line.slice(start,end)+(end<line.length?'…':''));
      }
    }
    if (!count) return {ok:true,text:'В файле '+name+' совпадений нет.'};
    const heading = name+' · строк с совпадениями: '+count+(count>10?' (первые 10)':'');
    return {ok:true,text:heading+'\n'+lines.join('\n')};
  }
  async function freeDestination(dir,name) {
    if (!validName(name)) fail('Недопустимое имя файла назначения.');
    const target = path.join(dir,name);
    const exists = await fs.lstat(target).then(()=>true,error=>{
      if (error.code === 'ENOENT') return false;
      throw error;
    });
    if (exists) fail('Назначение уже существует.');
    return target;
  }
  function remember(moves,text,undo=false) {
    const now = Date.now();
    for (const [id,p] of plans) if (p.expires <= now) plans.delete(id);
    const planId = crypto.randomUUID();
    plans.set(planId,{moves,undo,expires:now+ttl});
    return {ok:true,text,planId};
  }
  async function prepare(intent = {}) {
    try {
      const {kind,name,target} = intent;
      if (kind === 'undo') return await undoPlan();
      const dir = await directory(intent.folder || 'desktop');
      const rootStat = await checkDir(dir);
      if (kind === 'text-search') return await searchText(dir,name,intent.needle);
      const rows = await entries(dir);
      if (kind === 'list') return {ok:true,text:rows.length ? 'Всего: ' + rows.length + '\n' +
        summary(rows,e => e.name + (e.isDirectory() ? '/' : '')) : 'Папка пуста.'};
      if (kind === 'rename' || kind === 'move') {
        const {file,stat} = await locate(dir,name);
        const destDir = kind === 'move' ? await directory(target) : dir;
        const destStat = await checkDir(destDir);
        const dest = await freeDestination(destDir,kind === 'rename' ? target : path.basename(file));
        return remember([{file,dest,stat,rootStat,destStat}], 'Подтвердите действие\n' + file + ' → ' + dest);
      }
      if (kind !== 'sort') fail('Неизвестная операция с файлами.');
      const links = rows.filter(e => e.isFile() && /\.(lnk|url)$/i.test(e.name)).map(e => path.join(dir,e.name));
      if (links.length > 500) fail('Слишком много ярлыков для одной сортировки (более 500).');
      const eligible = [];
      for (const file of links) {
        const stat = await fs.lstat(file).catch(() => null);
        if (stat?.isFile() && !stat.isSymbolicLink() && stat.size <= 1024*1024) eligible.push(file);
      }
      const metadata = resolveShortcuts ? await resolveShortcuts(eligible.filter(f => /\.lnk$/i.test(f))) : {};
      const moves = [], skipped = [];
      for (const file of links) {
        let info = metadata instanceof Map ? metadata.get(file) : metadata?.[file];
        try {
          const stat = await fs.lstat(file);
          if (!eligible.includes(file) || !stat.isFile() || stat.isSymbolicLink() || stat.size > 1024*1024 || !validName(path.basename(file))) throw new Error();
          if (/\.url$/i.test(file)) {
            const handle = await fs.open(file,'r');
            try {
              const buf = Buffer.alloc(8192);
              const {bytesRead} = await handle.read(buf,0,buf.length,0);
              const content = buf.subarray(0,bytesRead);
              const decoded = content[0] === 0xff && content[1] === 0xfe ? content.subarray(2).toString('utf16le') : content.toString('utf8');
              info = {url:decoded.match(/^URL\s*=\s*(.+)$/im)?.[1]?.trim()};
            } finally { await handle.close(); }
          }
          const category = classify(info);
          if (!category) throw new Error();
          const sub = path.join(dir,category);
          const existing = await fs.lstat(sub).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
          const destStat = existing ? await checkDir(sub) : null;
          const dest = existing ? await freeDestination(sub,path.basename(file)) : path.join(sub,path.basename(file));
          moves.push({file,dest,stat,rootStat,destStat,category});
        } catch { skipped.push(path.basename(file)); }
      }
      const games = moves.filter(m => m.category === 'Игры').length;
      const missing = [...new Set(moves.filter(m=>!m.destStat).map(m=>m.category))];
      const text = 'Найдено ярлыков: ' + links.length + '. К переносу: ' + moves.length +
        '\nИгры: ' + games + ', Программы: ' + (moves.length-games) + ', Пропущено: ' + skipped.length +
        (missing.length ? '\nСоздам на рабочем столе: ' + missing.join(', ') + '.' : '') +
        (moves.length ? '\nВыполнить перенос?\n' + summary(moves,m => path.basename(m.file) + ' → ' + m.category) : '') +
        (skipped.length ? '\nБез изменений:\n' + summary(skipped) : '');
      return moves.length ? remember(moves,text) : {ok:true,text};
    } catch (e) { return {ok:false,text:explain(e)}; }
  }
  async function execute(planId, {signal, allowed = ()=>true} = {}) {
    const plan = plans.get(planId);
    plans.delete(planId);
    if (!plan || plan.expires <= Date.now()) return {ok:false,text:'Срок плана истёк или он уже выполнен.',changed:0,verified:false};
    let changed = 0, confirmed = 0, verified = true;
    const messages = [], createdDirs = new Map(), reverse = [];
    let remaining = plan.moves.slice();
    for (const m of plan.moves) {
      if (signal?.aborted || !allowed()) { verified = false; messages.unshift('Остановлено.'); break; }
      let source, dest, copied = false;
      try {
        const sourceDir = path.dirname(m.file), destDir = path.dirname(m.dest);
        await checkDir(sourceDir,m.rootStat);
        const original = await fs.lstat(m.file);
        if (!original.isFile() || !unchanged(original,m.stat)) fail('Исходный файл изменился.');
        if (m.category && !m.destStat) {
          if (!createdDirs.has(destDir)) {
            await fs.mkdir(destDir);
            createdDirs.set(destDir,await checkDir(destDir));
          }
        }
        const destStat = await checkDir(destDir,m.destStat || createdDirs.get(destDir));
        await freeDestination(destDir,path.basename(m.dest));
        source = await fs.open(m.file,'r');
        const stat = await source.stat();
        if (!stat.isFile() || !unchanged(stat,m.stat) || stat.size > maxBytes) fail('Исходный файл изменился.');
        // A same-volume link preserves the file identity, ACLs and alternate
        // streams. Both paths fail if the destination appeared after preview.
        const sameVolume = stat.dev === destStat.dev;
        if (sameVolume) await fs.link(m.file, m.dest);
        else await fs.copyFile(m.file, m.dest, fs.constants.COPYFILE_EXCL);
        copied = true;
        dest = await fs.open(m.dest,'r');
        const destIdentity = await dest.stat();
        if (sameVolume ? !same(stat,destIdentity) : await hashHandle(source) !== await hashHandle(dest))
          fail('Проверка копии не пройдена.');
        await dest.close(); dest = null;
        await checkDir(sourceDir,m.rootStat);
        await checkDir(destDir,destStat);
        const current = await fs.lstat(m.file), destination = await fs.lstat(m.dest);
        if (!current.isFile() || current.isSymbolicLink() || !unchanged(current,stat) ||
            !destination.isFile() || destination.isSymbolicLink() || !same(destination,destIdentity) ||
            destination.size !== stat.size) fail('Файл изменился во время операции.');
        await fs.unlink(m.file);
        changed++;
        await source.close(); source = null;
        await checkDir(destDir,destStat);
        const final = await fs.lstat(m.dest);
        const gone = await fs.lstat(m.file).then(() => false,e => e.code === 'ENOENT');
        if (!same(final,destIdentity) || !final.isFile() || final.size !== stat.size || !gone) fail('Итоговая проверка не пройдена.');
        confirmed++;
        if (plan.undo) {
          remaining = remaining.filter(item=>item !== m);
          await saveUndo(remaining);
        } else {
          reverse.unshift({file:m.dest,dest:m.file,stat:final,rootStat:destStat,destStat:m.rootStat});
          await saveUndo(reverse);
        }
        messages.push(path.basename(m.file) + ' → ' + m.dest);
      } catch (e) {
        verified = false;
        messages.unshift(path.basename(m.file) + ': ' + explain(e) +
          (copied ? ' Проверьте копию по пути ' + m.dest + '.' : ''));
      } finally {
        if (source) await source.close().catch(() => {});
        if (dest) await dest.close().catch(() => {});
      }
    }
    const label = plan.undo ? 'Возвращено: ' : verified ? 'Перемещено: ' : 'Подтверждено перемещений: ';
    return {ok:verified,changed,verified,text:label + confirmed + ' из ' + plan.moves.length + '.\n' + summary(messages)};
  }
  return {prepare,execute,cancel:id => plans.delete(id)};
}
module.exports = {createFilePlanner};

