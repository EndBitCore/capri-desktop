'use strict';

// "Who is this? What anime is it?": a picture of the screen (or of the window in front) goes to trace.moe, which
// knows every frame of anime ever aired (free, no key): the show, the episode, the minute. Then AniList (free, no key)
// gives its characters, with their names in Latin and Japanese and a few words about each, so her brain can tell
// who is on screen by their look (hair, clothes) instead of guessing "some anime girl".
// Works for frames of the show itself (a video, a screenshot); fan art and games aren't in trace.moe.

const web = require('./web');

const SURE = 0.86; // trace.moe's own advice: below ~0.87 it's most likely the wrong show
const requestSignal = (signal, ms) => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);

async function traceMoe(jpeg, { fetchImpl, signal } = {}) {
  const f = fetchImpl || web.fetcher();
  const res = await f('https://api.trace.moe/search?cutBorders&anilistInfo', {
    method: 'POST', body: jpeg, headers: { 'Content-Type': 'image/jpeg' }, signal: requestSignal(signal, 15000),
  });
  if (res.status === 402 || res.status === 429) throw new Error('trace.moe: the free limit for now is used up, try again later');
  if (!res.ok) throw new Error(`trace.moe: HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`trace.moe: ${json.error}`);
  const top = (json.result || [])[0];
  if (!top) return null;
  const a = top.anilist || {};
  const t = a.title || {};
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return {
    anilistId: typeof a === 'object' ? a.id : a,
    title: t.english || t.romaji || t.native || top.filename || '?',
    titles: [t.english, t.romaji, t.native, ...(a.synonyms || [])].filter(Boolean).slice(0, 5),
    episode: top.episode ?? null,
    at: Number.isFinite(top.from) ? mmss(top.from) : null,
    similarity: Math.round((top.similarity || 0) * 100) / 100,
    adult: Boolean(a.isAdult),
  };
}

const QUERY = `query ($id: Int) { Media(id: $id) { characters(sort: [ROLE, RELEVANCE, ID], perPage: 14) { edges { role node { name { full native } gender description(asHtml: false) } } } } }`;

async function characters(id, { fetchImpl, signal } = {}) {
  if (!id) return [];
  const f = fetchImpl || web.fetcher();
  const res = await f('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: QUERY, variables: { id: Number(id) } }), signal: requestSignal(signal, 10000),
  });
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data?.Media?.characters?.edges || []).map((e) => ({
    name: e.node?.name?.full || '?', native: e.node?.name?.native || '', role: String(e.role || '').toLowerCase(),
    gender: e.node?.gender || '',
    about: String(e.node?.description || '').replace(/~!.*?!~/gs, '').replace(/__|\*\*|\[|\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().slice(0, 220),
  }));
}

/** The best of these pictures (the window in front, the whole screen): { ok, sure, title, episode, at, characters } */
async function identify(pictures, opts = {}) {
  let best = null, lastErr = null;
  for (const jpeg of pictures.filter(Boolean)) {
    if (opts.signal?.aborted) break;
    try {
      const r = await traceMoe(jpeg, opts);
      if (r && (!best || r.similarity > best.similarity)) best = r;
      if (best?.similarity >= 0.95) break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!best) return { ok: false, error: lastErr?.message || 'not found' };
  const sure = best.similarity >= SURE;
  const chars = sure && !opts.skipCharacters && !opts.signal?.aborted ? await characters(best.anilistId, opts).catch(() => []) : [];
  return { ok: true, sure, ...best, characters: chars };
}

/** It in a few lines for her brain. */
function brief(r) {
  if (!r?.ok) return '';
  if (!r.sure) return `Anime search (trace.moe) is NOT sure (similarity ${r.similarity}): maybe "${r.title}". Don't name characters from it; say what you see and that you are not sure.`;
  const head = `Anime identified by trace.moe (similarity ${r.similarity}): "${r.title}"${r.titles.length > 1 ? ` (also: ${r.titles.slice(1).join(' / ')})` : ''}${r.episode ? `, episode ${r.episode}` : ''}${r.at ? ` at ${r.at}` : ''}.`;
  const cast = r.characters.map((c) => `- ${c.name}${c.native ? ` (${c.native})` : ''}, ${c.role}${c.gender ? `, ${c.gender.toLowerCase()}` : ''}${c.about ? `: ${c.about}` : ''}`).join('\n');
  return `${head}\nIts characters (AniList) — match the ones on screen by their look (hair, eyes, clothes):\n${cast || '(no list)'}`;
}

module.exports = { identify, traceMoe, characters, brief, SURE };
