'use strict';

// Her own internet, for a local brain: she finds things out herself, as text, without opening a browser.
// search(): DuckDuckGo's plain HTML results and Wikipedia's search, asked together (no key, no account), merged.
// read(): a page as plain text (scripts, menus and markup dropped). lookup(): both at once, the fast way, the results
// and the text of the first pages read in parallel, so her brain gets everything in ONE step instead of three.
// Electron's own network is used (your system proxy or VPN apply), with short timeouts and a 10-minute cache.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const CACHE_MS = 10 * 60e3;
const cache = new Map();

let netFetch = null;
function fetcher() {
  if (netFetch) return netFetch;
  return require('./network-fetch');
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', copy: '©', deg: '°' };
const entities = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') {
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  }
  return ENT[e.toLowerCase()] ?? m;
});
const strip = (html) => entities(String(html).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

/** A page's HTML as readable text: { title, text }. */
function htmlToText(html) {
  let s = String(html || '');
  const title = strip(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(s)?.[1] || '');
  s = s.replace(/<(script|style|noscript|svg|template|iframe|head|nav|footer|aside|form|button|select)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<[^>]+>/g, ' ');
  const text = entities(s).split('\n').map((l) => l.replace(/[ \t\r\f\v]+/g, ' ').trim()).filter((l) => l.length > 1).join('\n').replace(/\n{3,}/g, '\n\n');
  return { title, text };
}

/** DuckDuckGo's HTML results page -> [{ title, url, snippet }]. */
function parseDuck(html) {
  const out = [];
  const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]+class="[^"]*result__a|$)/gi;
  for (let m; (m = re.exec(html)) && out.length < 10;) {
    let url = entities(m[1]);
    const real = /[?&]uddg=([^&]+)/.exec(url);
    if (real) url = decodeURIComponent(real[1]);
    if (url.startsWith('//')) url = `https:${url}`;
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js|ad_domain|ad_provider/.test(url)) continue; // ads
    const snippet = strip(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/i.exec(m[3])?.[1] || '');
    out.push({ title: strip(m[2]), url, snippet });
  }
  return out;
}

async function get(url, { timeout = 6000, method = 'GET', body = null, headers = {} } = {}) {
  const res = await fetcher()(url, { method, body, headers: { 'User-Agent': UA, 'Accept-Language': 'ru,en;q=0.8', ...headers }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') || '';
  let charset = /charset=([\w-]+)/i.exec(type)?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 2048).toString('latin1'))?.[1] || 'utf-8';
  try { return { text: new TextDecoder(charset.toLowerCase()).decode(buf), type }; } catch { charset = 'utf-8'; return { text: buf.toString('utf8'), type }; }
}

const isRu = (q) => /[а-яё]/i.test(q);

async function duck(query) {
  const body = new URLSearchParams({ q: query, kl: isRu(query) ? 'ru-ru' : 'wt-wt' }).toString();
  const { text } = await get('https://html.duckduckgo.com/html/', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 5000 });
  return parseDuck(text);
}

async function wiki(query) {
  const lang = isRu(query) ? 'ru' : 'en';
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&utf8=1&srsearch=${encodeURIComponent(query)}`;
  const { text } = await get(url, { timeout: 4000 });
  return (JSON.parse(text).query?.search || []).map((r) => ({ title: `${r.title} — Википедия`, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, '_'))}`, snippet: strip(r.snippet) }));
}

/** [{ title, url, snippet }]: the web first, Wikipedia after it (both asked at once). */
function browserOnly(){try{return require('./config').load().browserOnlySearch===true;}catch{return false;}}
function showSearch(query){if(browserOnly())return;try{require('electron').shell.openExternal('https://www.google.com/search?q='+encodeURIComponent(query)).catch(()=>{});}catch{}}
async function search(query, { limit = 6 } = {}) {
  const q = String(query || '').trim().slice(0, 300);
  if (!q) return [];
  if(browserOnly()){const page=await require('./browser-window').readPage('https://www.google.com/search?q='+encodeURIComponent(q));if(!page.results.length)throw Error('В браузере нет результатов поиска. Проверьте подключение, CAPTCHA или согласие на cookies.');return page.results.slice(0,limit);}
  showSearch(q);
  const key = `s:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const [web, wp] = await Promise.allSettled([duck(q), wiki(q)]);
  const seen = new Set();
  const all = [...(web.value || []), ...(wp.value || [])].filter((r) => (seen.has(r.url) ? false : seen.add(r.url))).slice(0, limit);
  if (!all.length && web.status === 'rejected' && wp.status === 'rejected') throw new Error(`Не удалось подключиться к поиску и Википедии (${web.reason?.message || 'ошибка сети'}). Проверьте VPN, прокси или доступность этих сайтов.`);
  cache.set(key, { at: Date.now(), value: all });
  return all;
}

/** A page as text: { url, title, text } (text cut to `max` characters). */
async function read(url, { max = 6000, timeout = 6000, open = true } = {}) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) throw new Error('give a full http(s) address');
  if(browserOnly())return require('./browser-window').readPage(u,{max});
  if(open)try{require('electron').shell.openExternal(u).catch(()=>{});}catch{}
  const key = `r:${u}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.value, text: hit.value.text.slice(0, max) };
  const { text: body, type } = await get(u, { timeout });
  const page = /html|xml/i.test(type) || /<html|<body/i.test(body.slice(0, 2000)) ? htmlToText(body) : { title: '', text: body };
  const value = { url: u, title: page.title, text: page.text.slice(0, 20000) };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return { ...value, text: value.text.slice(0, max) };
}

/** The fast way: the results AND the text of the first `pages` of them, read in parallel. */
async function lookup(query, { pages = 2, perPage = 2500 } = {}) {
  const results = await search(query);
  if(browserOnly())return {results:results.map((r,i)=>({n:i+1,...r})),pages:[]};
  const firstPages = results.filter((r) => !/youtube\.com|tiktok\.com|instagram\.com|facebook\.com|vk\.com\/video/.test(r.url)).slice(0, pages);
  const read2 = await Promise.allSettled(firstPages.map((r) => read(r.url, { max: perPage, timeout: 4500, open: false })));
  return {
    results: results.map((r, i) => ({ n: i + 1, ...r })),
    pages: read2.map((p, i) => (p.status === 'fulfilled' ? { url: firstPages[i].url, title: p.value.title, text: p.value.text } : null)).filter(Boolean),
  };
}

/** lookup() in a few lines for her brain's prompt. */
function brief(found, max = 3500) {
  const lines = found.results.map((r) => `[${r.n}] ${r.title} — ${r.url}\n${r.snippet}`);
  for (const p of found.pages) lines.push(`--- ${p.title || p.url} (${p.url}):\n${p.text}`);
  return lines.join('\n').slice(0, max);
}

/** The result links, small, for the chat: [{ title, url }]. */
function sources(found, limit = 5) {
  return (found?.results || []).slice(0, limit).map((r) => ({ title: String(r.title || r.url || '').slice(0, 180), url: r.url })).filter((r) => /^https?:\/\//i.test(r.url));
}

module.exports = { fetcher, search, read, lookup, brief, sources, parseDuck, htmlToText, _cache: cache, _setFetch: (f) => { netFetch = f; } };
