'use strict';
const normalize = value => String(value).toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function songRequest(value) {
  const original = String(value || '').replace(/[\r\n#]+/g, ' ').replace(/\s+/g, ' ').trim();
  let query = original.replace(/^(?:капри[, ]+)?(?:включи|включай|поставь|play)\s+(?:(?:песню|трек|музыку|song)\s+)?/iu, '').replace(/[,\s]+(?:пожалуйста|please)[.!]*$/iu, '').trim();
  query = query.replace(/(?:the\s+)?living\s+t(?:o|om)b?stone|(?:зэ\s+)?ливинг\s+томбстоун/giu, 'The Living Tombstone');
  const split = /^(.*?)\s+(?:от|by)\s+(.+?)[.!]*$/iu.exec(query);
  let title = split ? split[1].trim().replace(/^[«"']|[»"']$/g, '') : query;
  const artist = split ? split[2].trim() : '';
  if (/living tombstone/i.test(artist) && normalize(title) === 'это было так давно') title = "It's Been So Long";
  return { original, title, artist, query: artist ? `${title} ${artist}` : query };
}
function chooseMusicQuery(query, original) {
  const full = songRequest(original);
  return full.artist && /(?:включи|включай|поставь|play)/iu.test(original) ? `${full.title} by ${full.artist}` : query;
}
function videoCandidates(html) {
  const decode = value => { try { return JSON.parse(`"${value}"`); } catch { return ''; } };
  return String(html).split('"videoRenderer":').slice(1).map(block => {
    const id = /"videoId":"([\w-]{11})"/.exec(block)?.[1];
    const title = /"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(block)?.[1];
    const owner = /"(?:ownerText|longBylineText)":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(block)?.[1];
    return id && title ? { id, title: decode(title), artist: decode(owner || '') } : null;
  }).filter(Boolean);
}
function selectVideo(request, candidates) {
  const terms = normalize(request.title).split(' ').filter(Boolean);
  const artistTerms = normalize(request.artist).split(' ').filter(word => word !== 'the');
  const ranked = candidates.map(video => {
    const title = normalize(video.title), owner = normalize(video.artist), combined = `${title} ${owner}`;
    const artistOK = artistTerms.every(word => combined.includes(word));
    const titleScore = terms.length ? terms.filter(word => title.includes(word)).length / terms.length : 0;
    let score = titleScore * 10 + Number(artistTerms.length > 0 && artistTerms.every(word => owner.includes(word))) * 4;
    if (/cover|remix|live|sped up|slowed|кавер|ремикс/.test(title) && !/cover|remix|live|sped up|slowed|кавер|ремикс/.test(normalize(request.title))) score -= 4;
    return { video, artistOK, titleScore, score };
  }).filter(item => item.artistOK && item.titleScore >= .65).sort((a, b) => b.score - a.score);
  return ranked[0]?.video || null;
}
module.exports = { songRequest, chooseMusicQuery, videoCandidates, selectVideo };
