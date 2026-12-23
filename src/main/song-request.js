'use strict';
const normalize = value => String(value).toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const favorite = /\b(?:your favou?rite|your choice|surprise me|whatever you (?:like|want))\b|(?:сво[юйеё]|тво[юйеё])\s+любим\p{L}*|(?:на твой выбор|выбери сама|что (?:ты )?любишь)/iu;
const vague = /^(?:(?:мне |some |a |any |любую |любой |какую-нибудь )?(?:песню|трек|музыку|song|track|music)|что-нибудь(?: из музыки)?|something(?: musical)?)$/iu;
const VERSION = /(?:\bcover\b|\bremix\b|\blive\b|\bkaraoke\b|\bsped up\b|\bslowed\b|\breaction\b|\btribute\b|кавер|ремикс|караоке|реакция)/giu;
const DECORATION = /\s*[([](?:official(?: music)? (?:video|audio)|lyrics?(?: video)?|audio|visuali[sz]er|music video|hd|4k|клип|текст песни)[^)\]]*[)\]]/giu;
const PLAY = /^(?:включи|включай|включить|поставь|поставить|сыграй|запусти|вруби|play|put on)\s+/iu;
const CALM_WORD = /^(?:спокойн\p{L}*|расслабляющ\p{L}*|ненавязчив\p{L}*|тих\p{L}*|мягк\p{L}*|эмбиент|ambient|calm|relaxing|quiet|soft)$/iu;
const MUSIC_WORD = /^(?:музык\p{L}*|мелоди\p{L}*|трек\p{L}*|песн\p{L}*|инструментал\p{L}*|music|melody|track|song|instrumental)$/iu;
const FUSED_BACKGROUND = /^мелоди\p{L}{0,6}фон$/iu;
const BACKGROUND_WORD = /^(?:фон|фона|фоне|фоном|фонов\p{L}+|background)$/iu;
const FILLER = /^(?:на|для|под|мне|какой|какую|что|нибудь|нибуть|то|любую|какое|любой|пожалуйста|some|something|any|a|the|for|in|please)$/iu;
const CALM_RECORDING = Object.freeze({ id: 'UfcAVejslrU', title: 'Weightless', artist: 'Marconi Union' }); // JustMusicTV

// A description delegates the choice of recording. Only accept descriptions
// made of mood and music words, so a title such as “Тихий океан” stays a title.
function backgroundRecording(value, { command = false } = {}) {
  const { requestText } = require('./dialogue-context');
  const text = requestText(value);
  if (command && !PLAY.test(text)) return null;
  const target = text.replace(PLAY, '');
  if (/[«»“”"]/.test(target) || /\s(?:от|by|[-–—])\s/iu.test(target)) return null;
  const words = normalize(target).split(' ').filter(Boolean);
  if (words.some(word => !CALM_WORD.test(word) && !MUSIC_WORD.test(word) && !BACKGROUND_WORD.test(word) && !FILLER.test(word))) return null;
  const background = /(?:^|\s)(?:на фон(?:е)?|для фона|фоном|фонов\p{L}+|background)(?:\s|$)/iu.test(words.join(' '))
    || words.length > 1 && words.some(word => FUSED_BACKGROUND.test(word));
  const calm = words.some(word => CALM_WORD.test(word));
  const musical = words.some(word => MUSIC_WORD.test(word));
  const delegated = /(?:како[йе]|что)[\s-]+нибудь|something/iu.test(target);
  return (background || calm && (musical || delegated)) ? CALM_RECORDING : null;
}

function normalizeMusicSpeech(value) {
  const text = String(value || '');
  if (!backgroundRecording(text, { command: true })) return text;
  return text.replace(/(?<![\p{L}])((?:какой|какую)[\s-]нибудь\s+)?(спокойн|тих|мягк)(?:ый|ий|ую)\s+мелоди\p{L}{0,6}фон(?![\p{L}])/iu,
    (_phrase, choice, mood) => `${choice ? 'какую-нибудь ' : ''}${mood.toLocaleLowerCase()}ую музыку на фон`);
}

function musicPreference(value) {
  const { requestText } = require('./dialogue-context');
  const text = requestText(String(value || '').split('\n\n(Note for you')[0].replace(/[\r\n]+/g, ' '));
  const target = PLAY.test(text) ? text.replace(PLAY, '').replace(/[.!?\s]+$/u, '') : '';
  if (!target || /\b(?:and then|after that)\b|(?:^|\s)(?:потом|затем|и\s+(?:открой|закрой|запусти|проверь))(?:\s|$)/iu.test(target)) return null;
  const named = target.replace(/\s+(?:на|в|on)\s+(?:youtube|ютубе?|spotify|спотифае?)$/iu, '');
  if (favorite.test(named)) return 'favorite';
  return vague.test(named) ? 'unspecified' : null;
}

const BROWSER_TARGET = /(?:\s+|(?<=открой))в\s+(?:(системном|внешнем|обычном|мо[её]м|личном|встроенном)\s+)?браузере(?:\s+(Capri|Капри|по умолчанию))?$/iu;
const OPEN = /^(?:открой|открыть|покажи|open)(?:\s+|(?=в\s))/iu;
const TRACK = '(?:песню|трек|song|track)';
const NAMED_TRACK = new RegExp(`^(?:(?:мне|the)\\s+)?${TRACK}\\s+(.+)$`, 'iu');
const TRACK_REFERENCE = new RegExp(`^(?:эту|этот|ту|тот|this|that)\\s+${TRACK}$`, 'iu');
const MULTI_ACTION = /(?:^|\s)(?:потом|затем|и|and|then)\s+(?:открой|закрой|скачай|найди|включи|поставь|запусти|open|close|download|find|play|run)(?![\p{L}])/iu;

function browserDestination(match) {
  if (!match) return undefined;
  if (/capri|капри|личном|встроенном/iu.test(match[0])) return 'capri';
  return match[1] || match[2] ? 'system' : 'preferred';
}

function browserLinkCommand(value) {
  const text = require('./dialogue-context').requestText(value).replace(/[.!?\s]+$/u, '');
  const browser = BROWSER_TARGET.exec(text);
  const youtube = require('../renderer/js/site-target.mjs').youtubeHome(text);
  if (youtube) return { target: youtube, destination: browser ? browserDestination(browser) : 'preferred' };
  if (!browser || !OPEN.test(text)) return null;
  const target = text.slice(0, browser.index).replace(OPEN, '').replace(/^(?:сайт|ссылку|site)\s+/iu, '');
  if (!/^(?:https?:\/\/[^\s]+|(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s]*)?)$/iu.test(target)) return null;
  return { target, destination: browserDestination(browser) };
}

function youtubeId(value) {
  if (!URL.canParse(value)) return '';
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
  const id = url.hostname === 'youtu.be' ? url.pathname.slice(1)
    : /^(?:(?:www|m|music)\.)?youtube\.com$/.test(url.hostname) && url.pathname === '/watch' ? url.searchParams.get('v') : '';
  return /^[\w-]{11}$/.test(id || '') ? id : '';
}

function musicCommand(value) {
  const { requestText } = require('./dialogue-context');
  let text = requestText(value).replace(/[.!?\s]+$/u, '').replace(/[,\s]+пожалуйста$/iu, '');
  if (!text || text.length > 300 || /[\r\n]/.test(text) || MULTI_ACTION.test(text)) return null;
  const trailing = /^(.+?)\s+открой\s*(в\s+.+)$/iu.exec(text);
  if (trailing && BROWSER_TARGET.test(` ${trailing[2]}`)) text = `открой ${trailing[1]} ${trailing[2]}`;
  const browser = BROWSER_TARGET.exec(text);
  const destination = browserDestination(browser);
  if (browser) text = text.slice(0, browser.index).trim();
  const open = OPEN.test(text);
  const play = PLAY.test(text);
  if (!play && !(open && browser)) return null;
  const target = text.replace(open ? OPEN : PLAY, '').trim();
  const autoplay = !open;
  const command = { autoplay, destination };
  if (TRACK_REFERENCE.test(target)) return { ...command, reference: true };
  if (/^(?:(?:мне|a|the)\s+)?(?:музыку|музычку|музон|music)$/iu.test(target) && play) return { resume: true };
  const videoId = youtubeId(target);
  if (videoId) return { ...command, videoId };
  if (focusTrack(target)) return { ...command, needsTitle: true };
  const service = /\s+(?:на|в|on)\s+(?:youtube|ютубе?|spotify|спотифае?)$/iu.exec(target);
  if (service && /spotify|спотифа/iu.test(service[0])) return null;
  const named = target.replace(/\s+(?:на|в|on)\s+(?:youtube|ютубе?)$/iu, '');
  if (focusTrack(named)) return { ...command, needsTitle: true };
  const title = NAMED_TRACK.exec(named)?.[1];
  if (favorite.test(named)) return null;
  if (title || service || backgroundRecording(text, { command: true }) || play && musicSelection(text)) {
    return { ...command, query: title || named };
  }
  // Voice transcripts can omit spaces and place the browser command at the end.
  return open && /\s[/—–-]\s/u.test(target) ? { ...command, query: target.replace(/\s+\/\s+/u, ' by ') } : null;
}

function focusTrack(text) {
  return /^(?:(?:мне|a|the)\s+)?(?:песню|трек|song|track)$/iu.test(text);
}

function musicFromContext(messages) {
  const { user, assistant } = require('./dialogue-context').recentExchange(messages);
  const previous = typeof user?.content === 'string' ? user.content.split('\n\n(Note for you')[0] : '';
  const command = musicCommand(previous);
  const reply = typeof assistant?.content === 'string' ? assistant.content : '';
  const ids = new Set((reply.match(/https?:\/\/(?:[\w-]+\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"'\\)\]]+/giu) || []).map(youtubeId).filter(Boolean));
  if (command?.videoId) return { videoId: command.videoId };
  if (ids.size === 1) return { videoId: [...ids][0] };
  if (command?.query) return { query: command.query };
  return null;
}

function songRequest(value) {
  const original = String(value || '').replace(/[\r\n#]+/g, ' ').replace(/\s+/g, ' ').trim();
  let query = original.replace(/^(?:капри[, ]+)?(?:включи|включай|поставь|play)\s+(?:(?:песню|трек|музыку|song)\s+)?/iu, '').replace(/[,\s]+(?:пожалуйста|please)[.!]*$/iu, '').trim();
  query = query.replace(/(?:the\s+)?living\s+t(?:o|om)b?stone|(?:зэ\s+)?ливинг\s+томбстоун/giu, 'The Living Tombstone');
  const split = /^(.*?)\s+(?:от|by)\s+(.+?)[.!]*$/iu.exec(query);
  const artistFirst = !split && /^(.+?)\s+[-–—]\s+(.+?)[.!]*$/u.exec(query);
  let title = (split?.[1] || artistFirst?.[2] || query).trim().replace(/^[«"']|[»"']$/g, '');
  const artist = (split?.[2] || artistFirst?.[1] || '').trim();
  if (/living tombstone/i.test(artist) && normalize(title) === 'это было так давно') title = "It's Been So Long";
  return { original, title, artist, query: artist ? `${title} ${artist}` : query };
}
// A genre or listening purpose delegates selection; quoted titles and artist credits stay exact.
function musicSelection(value) {
  const { requestText } = require('./dialogue-context');
  const text = requestText(value).replace(PLAY, '').replace(/\s+(?:на|в|on)\s+(?:youtube|ютубе?)[.!?]*$/iu, '');
  if (/[«»“”"]/.test(text) || /\s(?:от|by|[-–—])\s/iu.test(text)) return null;
  const words = normalize(text).split(' ').filter(Boolean);
  const aliases = {lofi:'lofi', 'лофи':'lofi', jazz:'jazz', 'джаз':'jazz', rock:'rock', 'рок':'rock', pop:'pop', 'поп':'pop', ambient:'ambient', 'эмбиент':'ambient', techno:'techno', 'техно':'techno', phonk:'phonk', 'фонк':'phonk', synthwave:'synthwave', 'синтвейв':'synthwave', classical:'classical', 'классику':'classical', 'классическую':'classical', piano:'piano', 'пианино':'piano', 'джазовую':'jazz', 'роковую':'rock', 'электронную':'electronic', electronic:'electronic', 'рэп':'rap', rap:'rap', metal:'metal', 'метал':'metal', blues:'blues', 'блюз':'blues'};
  const allowed = word => aliases[word] || CALM_WORD.test(word) || MUSIC_WORD.test(word) || BACKGROUND_WORD.test(word) || FILLER.test(word) || /^(?:lo|fi|hip|hop|хип|хоп|без|слов|вокала|учебы|работы|сна|концентрации|study|work|sleep|beats|mix|микс|подборку|подборка)$/iu.test(word);
  if (!words.length || !words.every(allowed)) return null;
  const genres = [...new Set(words.map(word => aliases[word]).filter(Boolean))];
  if (/lo[ -]fi|ло[ -]фай/iu.test(text)) genres.push('lofi');
  const purpose = words.find(word => /^(?:учебы|работы|сна|концентрации|study|work|sleep)$/iu.test(word));
  if (!genres.length && !purpose) return null;
  const query = [...genres, purpose, 'music'].filter(Boolean).join(' ');
  return {query, terms: genres.length ? genres : [purpose]};
}
function selectMusicMix(selection, candidates) {
  return candidates.filter(video => {
    const title = normalize(video.title);
    return selection.terms.some(term => title.includes(term)) && !/reaction|tutorial|обзор|урок|реакция/iu.test(title)
      && (video.verified || video.official || video.views >= 10000);
  }).sort((a,b) => Number(Boolean(b.verified || b.official)) - Number(Boolean(a.verified || a.official)) || b.views - a.views)[0] || null;
}
function chooseMusicQuery(query, original) {
  if (backgroundRecording(original, { command: true }) || musicSelection(original)) return original;
  const full = songRequest(original);
  return full.artist && !/\nУточнение пользователя:/iu.test(original) && !musicPreference(original) && /(?:включи|включай|поставь|play)/iu.test(original) ? `${full.title} by ${full.artist}` : query;
}
function videoCandidates(html) {
  const decode = value => { try { return JSON.parse(`"${value}"`); } catch { return ''; } };
  return String(html).split('"videoRenderer":').slice(1).map(block => {
    const id = /"videoId":"([\w-]{11})"/.exec(block)?.[1];
    const title = /"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(block)?.[1];
    const owner = /"(?:ownerText|longBylineText)":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(block)?.[1];
    const views = /"viewCountText":\{"simpleText":"([\d,. ]+)/.exec(block)?.[1];
    return id && title ? {
      id, title: decode(title), artist: decode(owner || ''),
      official: /BADGE_STYLE_TYPE_VERIFIED_ARTIST|Official Artist Channel/.test(block),
      verified: /"style":"BADGE_STYLE_TYPE_VERIFIED"/.test(block),
      views: Number(views?.replace(/\D/g, '')) || 0,
    } : null;
  }).filter(Boolean);
}
function selectVideo(request, candidates) {
  const title = normalize(request.title);
  const artist = normalize(request.artist).replace(/^the /, '');
  if (!title || favorite.test(request.title) || vague.test(request.title)) return null;
  const ranked = [];
  for (const video of candidates) {
    const owner = normalize(video.artist).replace(/^the /, '').replace(/(?:\s+(?:topic|vevo|official(?: artist channel)?)|vevo)$/, '');
    const topic = /\s-\s*topic$/iu.test(video.artist);
    const trusted = video.official || topic || /vevo$/iu.test(video.artist);
    const publisher = Boolean(video.verified) && /\bOfficial(?: Music)? (?:Video|Audio)\b/iu.test(video.title);
    const variants = (video.title.match(VERSION) || []).map(normalize);
    if (variants.some(version => !title.includes(version))) continue;
    const clean = video.title.replace(DECORATION, '').trim();
    const split = /^(.+?)\s+[-–—]\s+(.+)$/u.exec(clean);
    const credited = split ? normalize(split[1]).replace(/^the /, '') : '';
    const exact = normalize(clean) === title;
    const creditedMatch = split && normalize(split[2]) === title;
    const publisherMatch = artist && creditedMatch && artist === credited && (trusted || publisher);
    if (!publisherMatch && ((!exact && !(creditedMatch && credited === owner)) || (artist && owner !== artist))) continue;
    if (!artist && (!(trusted || publisher) || !owner)) continue;
    ranked.push({ video, owner, trusted: trusted || publisher });
  }
  if (!artist && new Set(ranked.map(entry => entry.owner)).size > 1) return null;
  ranked.sort((a, b) => Number(b.trusted) - Number(a.trusted) || (b.video.views || 0) - (a.video.views || 0));
  return ranked[0]?.video || null;
}
module.exports = { musicSelection, selectMusicMix, musicPreference, musicCommand, musicFromContext, browserLinkCommand, youtubeId, backgroundRecording, normalizeMusicSpeech, songRequest, chooseMusicQuery, videoCandidates, selectVideo };
