'use strict';

const imagesearch = require('./imagesearch');

async function lookup(jpeg, { signal, lens = (image, options) => require('./browser').searchImage(image, options), api = imagesearch.lookup } = {}) {
  signal?.throwIfAborted();
  let google;
  try { google = await lens(jpeg, { signal }); }
  catch { signal?.throwIfAborted(); }
  if (google?.external) return { sources: [], images: [], match: '', unavailable: false, evidence: '', description: { text: google.text } };
  if (google && !google.blocked && (google.sources?.length || google.description?.text)) {
    return { sources: (google.sources || []).slice(0, 5), images: google.images || [], match: '', unavailable: false,
      description: google.description, searchUrl: google.url,
      evidence: JSON.stringify({ provider: 'Google Lens', matches: (google.sources || []).slice(0, 5), description: google.description, text: google.text?.slice(0, 1600) }).slice(0, 2800) };
  }
  const timeout = AbortSignal.timeout(4000);
  const found = await api(jpeg, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, skipCharacters: true });
  signal?.throwIfAborted();
  const sauce = found.sauce.filter(result => result.similarity >= 85).slice(0, 3);
  const sources = sauce.map(result => ({ title: result.title || result.characters || result.source || 'Совпадение', url: result.url }));
  const anime = found.anime?.sure ? found.anime : null;
  if (anime?.anilistId) sources.push({ title: anime.title, url: 'https://anilist.co/anime/' + anime.anilistId });
  // Service failures are operational diagnostics, never identification evidence.
  const evidence = JSON.stringify({ provider: 'reverse-image APIs', anime, matches: sauce }).slice(0, 2200);
  return { sources: sources.filter(source => /^https?:\/\//i.test(source.url)), evidence, images: [], match: anime?.title || '',
    searchUrl: google && !google.blocked ? google.url : undefined,
    unavailable: !sources.length && Boolean(found.errors.length) };
}

function present(found, query = '') {
  const terms = String(query || '').toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const sources = terms.length ? found.sources.filter(source => {
    const text = `${source.title} ${source.snippet || ''}`.toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  }) : found.sources;
  const best = sources[0];
  const description = found.description?.text ? [found.description.title, found.description.text].filter(Boolean).join('\n\n') : '';
  const descriptionMatches = description && terms.every(term => description.toLocaleLowerCase().includes(term));
  const text = descriptionMatches ? description : best ? [best.title, best.snippet].filter(Boolean).join('\n\n')
    : terms.length ? 'В найденных результатах нет такого текста.'
      : found.match || (found.unavailable ? 'Сервис поиска сейчас не вернул результаты. Повтори попытку позже.' : 'Совпадений по этому снимку не найдено.');
  return { text, sources, searchUrl: found.searchUrl, images: terms.length ? found.images.filter(image => sources.some(source => source.url === image.url)) : found.images };
}

module.exports = { lookup, present };
