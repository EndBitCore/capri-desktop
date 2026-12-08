'use strict';

// "Who is this?" about a picture you give her (a file, the clipboard, the screen): looked up on the internet by the
// picture itself, three ways at once, no keys needed:
//  - trace.moe: a frame of an anime (the show, episode, minute);
//  - SauceNAO: anime art, fan art, manga, illustrations (title, character names, artist, link);
//  - Yandex Images: anything (people, characters from games and films, places): what Yandex thinks it shows and the
//    pages where the same picture is, by their titles.
// What they found goes to her brain as text; she names who it is only from that.

const web = require('./web');
const anime = require('./anime');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const requestSignal = (signal, ms) => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);

function multipart(fields, file) {
  const boundary = `----capri${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const parts = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="image.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), file.data, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${boundary}` };
}

const unescapeHtml = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const clean = (s) => String(s || '').replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/<[^>]+>/g, '').replace(/\\"/g, '"').replace(/\s+/g, ' ').trim();

/** SauceNAO: [{ similarity, title, characters, source, creator, url }] (good matches only). */
async function saucenao(jpeg, { key = '', fetchImpl, signal } = {}) {
  const f = fetchImpl || web.fetcher();
  const { body, type } = multipart({}, { name: 'file', data: jpeg });
  const res = await f(`https://saucenao.com/search.php?output_type=2&numres=6&db=999${key ? `&api_key=${encodeURIComponent(key)}` : ''}`, {
    method: 'POST', body, headers: { 'Content-Type': type, 'User-Agent': UA }, signal: requestSignal(signal, 15000),
  });
  if (res.status === 429) throw new Error('SauceNAO: limit for now');
  if (res.status === 403) throw new Error('SauceNAO: сервис отклонил запрос (HTTP 403)');
  if (!res.ok) throw new Error(`SauceNAO: HTTP ${res.status}`);
  const json = await res.json();
  return (json.results || []).map((r) => ({
    similarity: Number(r.header?.similarity) || 0,
    title: r.data?.title || r.data?.source || r.data?.eng_name || r.data?.jp_name || r.data?.material || '',
    characters: r.data?.characters || '',
    source: r.data?.material || r.data?.source || '',
    creator: [].concat(r.data?.creator || r.data?.member_name || r.data?.author_name || []).join(', '),
    url: (r.data?.ext_urls || [])[0] || '',
  })).filter((r) => r.similarity >= 70);
}

/** Yandex Images by picture: { tags: [what it shows], sites: [{ title, snippet, url }], page } */
async function yandex(jpeg, { fetchImpl, signal } = {}) {
  const f = fetchImpl || web.fetcher();
  const { body, type } = multipart({}, { name: 'upfile', data: jpeg });
  const req = encodeURIComponent('{"blocks":[{"block":"b-page_type_search-by-image__link"}]}');
  let up;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      up = await f(`https://yandex.com/images/search?rpt=imageview&format=json&request=${req}`, {
        method: 'POST', body, headers: { 'Content-Type': type, 'User-Agent': UA }, signal: requestSignal(signal, 30000),
      });
      break;
    } catch (error) { if (attempt || signal?.aborted) throw error; }
  }
  if (!up.ok) throw new Error(`Yandex: HTTP ${up.status}`);
  const params = (await up.json())?.blocks?.[0]?.params;
  const query = params?.url || (params?.cbirId && params?.originalImageUrl && new URLSearchParams({ rpt: 'imageview', cbir_id: params.cbirId, url: params.originalImageUrl }).toString());
  if (!query) throw new Error('Yandex: no answer (a captcha?)');
  const page = `https://yandex.com/images/search?${query}`;
  try {
    const html = unescapeHtml(await (await f(page, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru,en;q=0.8' }, signal: requestSignal(signal, 30000) })).text());
    return { page, ...parseYandex(html) };
  } catch { return { page, tags: [], sites: [], images: [] }; }
}

function parseYandex(html) {
  const tags = new Set();
  const tagsAt = html.search(/CbirTags|"tags":\[|Tags-Item/);
  if (tagsAt >= 0) for (const m of html.slice(tagsAt, tagsAt + 4000).matchAll(/"text":"([^"]{2,80})"/g)) tags.add(clean(m[1]));
  for (const m of html.matchAll(/class="[^"]*(?:Tags-Item|CbirObjectResponse-Title|CbirTags-Item)[^"]*"[^>]*>([^<]{2,80})</g)) tags.add(clean(m[1]));
  const sites = [];
  const seen = new Set();
  for (const m of html.matchAll(/"title":"((?:[^"\\]|\\.){3,200})","description":"((?:[^"\\]|\\.){0,400})"[\s\S]{0,400}?"url":"(https?:[^"]+)"/g)) {
    const url = clean(m[3]);
    if (seen.has(url) || /yandex\./.test(url)) continue;
    seen.add(url);
    sites.push({ title: clean(m[1]), snippet: clean(m[2]).slice(0, 200), url });
    if (sites.length >= 8) break;
  }
  const images = [];
  for (const m of html.matchAll(/<li class="CbirSites-Item"[\s\S]*?<\/li>/g)) {
    const thumb = /<img class="Image Thumb-Image"[^>]*src="([^"]+)"[^>]*alt="([^"]*)"/.exec(m[0]);
    const page = /class="CbirSites-ItemTitle"[^>]*>\s*<a href="([^"]+)"/.exec(m[0]);
    if (!thumb || !page) continue;
    const image = new URL(thumb[1], 'https://yandex.com').href;
    const url = new URL(page[1], 'https://yandex.com').href;
    if (!/^https:/.test(image) || !/^https:/.test(url)) continue;
    images.push({ image, url, title: clean(thumb[2]) || url });
    if (images.length >= 8) break;
  }
  return { tags: [...tags].filter(Boolean).slice(0, 8), sites, images };
}

/** Reverse-image APIs only. The legacy yandex field remains for existing callers. */
async function lookup(jpeg, opts = {}) {
  opts.signal?.throwIfAborted();
  const deadline = AbortSignal.timeout(8000);
  opts = { ...opts, signal: opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline };
  const [a, s] = await Promise.allSettled([anime.identify([jpeg], opts), saucenao(jpeg, opts)]);
  return {
    anime: a.status === 'fulfilled' && a.value.ok ? a.value : null,
    sauce: s.status === 'fulfilled' ? s.value : [],
    yandex: null,
    errors: [...[a, s].filter((r) => r.status === 'rejected').map((r) => r.reason?.message || String(r.reason)),
      ...(a.status === 'fulfilled' && !a.value.ok && a.value.error ? [a.value.error] : [])],
  };
}

/** What was found, for her brain. */
function brief(found) {
  const out = [];
  if (found.anime?.sure) out.push(anime.brief(found.anime));
  for (const r of found.sauce.slice(0, 4)) out.push(`SauceNAO (${r.similarity}%): ${r.title}${r.characters ? ` — characters: ${r.characters}` : ''}${r.source && r.source !== r.title ? ` — from: ${r.source}` : ''}${r.creator ? ` — by ${r.creator}` : ''}${r.url ? ` ${r.url}` : ''}`);
  if (found.yandex?.tags?.length) out.push(`Yandex says the picture shows: ${found.yandex.tags.join(', ')}`);
  for (const s of found.yandex?.sites?.slice(0, 6) || []) out.push(`Page with the same picture: ${s.title}${s.snippet ? ` — ${s.snippet}` : ''} (${s.url})`);
  if (!out.length) return 'No verified identity was returned by the image services. Describe the visible image and state uncertainty. Service availability is not evidence about the image or the internet connection.';
  return `Found on the internet by the picture itself (reverse image search). Name the character / person only from this, and say where it is from:\n${out.join('\n')}`;
}

module.exports = { lookup, brief, saucenao, yandex, parseYandex, multipart };
