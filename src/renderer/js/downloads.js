import {windowArrival,sharpExit} from './window-effects.mjs';
import {setMotion} from './cpfx.js';
// Windows' animations off: this window stays still too (cp77.css)
try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.dataset.motion = 'reduced'; } catch { /* fine */ }
// Her setup window (dlwin.js): what she needs on this PC, and a button for each thing that's missing.

import { applyTheme } from './themes.mjs';

const dl = window.dl;
const $ = (id) => document.getElementById(id);
let closing = false;
function closeDownloads(later = false) {
  if (closing) return;
  closing = true;
  sharpExit(document.querySelector('.dlframe'), () => {
    if (later) dl.later();
    else dl.close();
  }, {sound:false});
}
dl.onShut?.(() => closeDownloads());

const T = {
  en: {
    title: 'Set her up', intro: 'What she needs to think and hear on this PC. Everything is downloaded once, from the same places as her native sibling, into {root}, and runs offline. What she already has is ticked.',
    brain: 'Brain', ears: 'Ears', smart: 'smartest',
    'ears-v3': ['Ears: Russian (GigaAM v3)', 'Recognizes Russian speech with punctuation and text normalization.'],
    engine: ['Brain engine (llama.cpp, graphics card)', 'Needed to think on this PC.'],
    'gemma-e4b': ['Gemma 4 E4B', 'Smart, sees your screen. 6 GB of video memory or more.'],
    get: 'Download', have: 'Ready', cancel: 'Stop', remove: 'Delete', sure: 'Sure? Delete', using: 'in use', removed: 'Deleted: the space is free again.',
    needs: 'She needs only three things: the engine, one brain and one pair of ears. The rest is extra: delete what you don’t use to free the disk.', all: 'Download what’s recommended', later: 'Later', folder: 'Open the folder',
    required: 'needed', recommended: 'recommended', unpack: 'Unpacking…', done: 'Done.', failed: 'It didn’t work: ',
    gb: 'GB', mb: 'MB', left: 'left',
  },
  ru: {
    title: 'Настроить Капри', intro: 'Что ей нужно, чтобы думать и слышать на этом ПК. Всё скачивается один раз, из тех же мест, что и у её «сестры», в {root}, и работает без интернета. То, что уже есть, отмечено.',
    brain: 'Мозг', ears: 'Уши', smart: 'умнее всех',
    'ears-v3': ['Уши: русский (GigaAM v3)', 'Распознаёт русскую речь с пунктуацией и нормализацией текста.'],
    engine: ['Движок мозга (llama.cpp, видеокарта)', 'Нужен, чтобы думать на этом ПК.'],
    'gemma-e4b': ['Gemma 4 E4B', 'Умная, видит экран. Видеопамять от 6 ГБ.'],
    get: 'Скачать', have: 'Готово', cancel: 'Стоп', remove: 'Удалить', sure: 'Точно удалить?', using: 'используется', removed: 'Удалено: место освобождено.',
    needs: 'Ей нужно всего три вещи: движок, один мозг и одни уши. Остальное — запасное: удалите то, чем не пользуетесь, чтобы освободить диск.', all: 'Скачать рекомендованное', later: 'Позже', folder: 'Открыть папку',
    required: 'нужно', recommended: 'рекомендуем', unpack: 'Распаковываю…', done: 'Готово.', failed: 'Не получилось: ',
    gb: 'ГБ', mb: 'МБ', left: 'осталось',
  },
};

let s = null;
let t = T.en;
let busy = null; // the id downloading

const amount = (bytes) => (bytes >= 1e9 ? `${(bytes / 1073741824).toFixed(1)} ${t.gb}` : `${Math.max(1, Math.round(bytes / 1048576))} ${t.mb}`);
const status = (text, kind = '') => {
  $('status').textContent = text || '';
  $('status').className = `status ${kind}`;
};

function render() {
  $('title').textContent = t.title;
  $('intro').textContent = `${t.intro.replace('{root}', s.root)}\n${t.needs}`;
  $('native').hidden = true;
  $('all').textContent = t.all;
  $('later').textContent = t.later;
  $('folder').textContent = t.folder;
  const groups = $('groups');
  groups.replaceChildren();
  for (const g of ['brain', 'ears']) {
    const box = document.createElement('section');
    box.className = 'group';
    const h = document.createElement('h2');
    h.textContent = t[g];
    box.append(h);
    for (const item of s.items.filter((i) => i.group === g)) {
      const [name, how] = t[item.id] || T.en[item.id] || [item.id, ''];
      const row = document.createElement('div');
      row.className = 'item';
      row.dataset.id = item.id;
      const title = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = name;
      title.append(b);
      for (const tag of [item.inUse && !item.required && t.using, item.required && t.required, item.recommended && t.recommended, item.smart && t.smart].filter(Boolean)) {
        const span = document.createElement('span');
        span.className = 'tag';
        span.textContent = tag;
        title.append(span);
      }
      const small = document.createElement('small');
      small.textContent = item.installed ? how : `${how} · ${amount(item.size)}`;
      const button = document.createElement('button');
      if (item.installed && !item.required && !item.inUse && !busy) {
        // an extra she doesn't use: deleted on a second click
        button.textContent = `${t.remove} · ${amount(item.bytes)}`;
        button.className = 'danger';
        button.onclick = async () => {
          if (button.dataset.sure !== '1') {
            button.dataset.sure = '1';
            button.textContent = t.sure;
            return;
          }
          const res = await dl.remove(item.id);
          s = { ...s, ...res };
          render();
          status(res.ok ? t.removed : `${t.failed}${res.error}`, res.ok ? 'good' : 'bad');
        };
      } else if (item.installed) {
        button.textContent = `✓ ${t.have}`;
        button.disabled = true;
        button.className = 'ok';
      } else if (busy === item.id) {
        button.textContent = t.cancel;
        button.className = 'danger';
        button.onclick = () => dl.cancel();
      } else {
        button.textContent = t.get;
        button.className = item.required || item.recommended ? 'primary' : '';
        button.disabled = Boolean(busy);
        button.onclick = () => get(item.id);
      }
      // the download, as a Cyberpunk data transfer: a segmented bar filling, its percent, speed and time left,
      // and a stream of hex running by
      const bar = document.createElement('div');
      bar.className = 'bar';
      bar.hidden = busy !== item.id;
      const fill = document.createElement('i');
      const pct = document.createElement('em');
      pct.textContent = '0%';
      bar.append(fill, pct);
      const feed = document.createElement('div');
      feed.className = 'feed';
      feed.hidden = busy !== item.id;
      feed.append(Object.assign(document.createElement('span'), { className: 'feed-hex' }), Object.assign(document.createElement('span'), { className: 'feed-rate' }));
      row.classList.toggle('is-loading', busy === item.id);
      row.append(title, button, small, bar, feed);
      box.append(row);
    }
    groups.append(box);
  }
  $('all').disabled = Boolean(busy) || !s.items.some((i) => (i.required || i.recommended) && !i.installed);
}

async function get(id) {
  busy = id;
  status('');
  render();
  const res = await dl.install(id);
  busy = null;
  s = { ...s, ...res };
  render();
  // just done: its row flashes cyan, glitching in
  if (res.ok) document.querySelector(`.item[data-id="${id}"]`)?.classList.add('just-done');
  if (!res.ok && !res.cancelled) status(`${t.failed}${res.error}`, 'bad');
  else if (res.ok) status(t.done, 'good');
  return res.ok;
}

async function boot() {
  s = await dl.state();
  setMotion(s.motion);
  applyTheme(s.theme);
  dl.onChanged?.((d) => {
    if (d?.theme) applyTheme(d.theme);
    if (d?.motion) setMotion(d.motion);
  });
  t = { ...T.en, ...(T[s.lang] || {}) };
  document.documentElement.lang = s.lang;
  document.title = `Capri — ${t.title}`;
  render();
  if (!closing) windowArrival(document.querySelector('.dlframe'),{sound:false});
  let last = null; // { id, at, done, rate }: for the speed and the time left
  const hex = () => Array.from({ length: 6 }, () => Math.floor(Math.random() * 0xffff).toString(16).toUpperCase().padStart(4, '0')).join(' ');
  const clock = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}` : `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`);
  dl.onProgress((p) => {
    const row = document.querySelector(`.item[data-id="${p.id}"]`);
    if (!row) return;
    const bar = row.querySelector('.bar');
    const fill = bar.querySelector('i');
    const pct = bar.querySelector('em');
    const rate = row.querySelector('.feed-rate');
    row.querySelector('.feed-hex').textContent = `0x${hex()}`;
    if (p.phase === 'unpack') {
      bar.classList.add('is-unpacking');
      pct.textContent = t.unpack.replace('…', '');
      rate.textContent = '';
      status(t.unpack);
    } else if (p.total) {
      bar.classList.remove('is-unpacking');
      const k = Math.min(1, p.done / p.total);
      fill.style.width = `${(k * 100).toFixed(1)}%`;
      pct.textContent = `${Math.floor(k * 100)}%`;
      const now = performance.now();
      if (last?.id === p.id && now - last.at > 400) {
        const r = (p.done - last.done) / ((now - last.at) / 1000);
        last = { id: p.id, at: now, done: p.done, rate: last.rate ? last.rate * 0.7 + r * 0.3 : r };
      } else if (last?.id !== p.id) last = { id: p.id, at: now, done: p.done, rate: 0 };
      const left = last.rate > 0 ? (p.total - p.done) / last.rate : 0;
      rate.textContent = last.rate > 0 ? `${amount(last.rate)}/s · ${t.left || 'left'} ${clock(left)}` : '';
      status(`${amount(p.done)} / ${amount(p.total)}`);
    }
  });
  $('all').onclick = async () => {
    // the engine first, then the recommended ones (one brain: Gemma 4 E4B, unless a brain is already there)
    const hasBrain = s.items.some((i) => i.model && i.installed);
    for (const item of s.items) {
      if (item.installed || !(item.required || item.recommended)) continue;
      if (item.model && hasBrain) continue;
      if (!(await get(item.id))) break;
    }
  };
  $('later').onclick = () => closeDownloads(true);
  $('folder').onclick = () => dl.folder();
}

$('x').onclick = () => closeDownloads();
boot();
