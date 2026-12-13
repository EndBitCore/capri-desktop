// How she sounds, not only what she says (v46): her feeling for an answer and her text made ready for a voice.
//
// Her brain starts an answer with one tag of how she feels — [[feel: tease]] — never shown (clean() drops every
// [[…]]). It picks her face now, and it's what a voice will use later: speed, pitch and colour per feeling (VOICE),
// with her interjections ("хм", "ох", "ха-ха") and her pauses (" — ") kept in the text so they can be heard.

// her feelings, the words a brain may use for them (English and Russian), and her face for each (panel.js FACES)
export const FEELS = {
  joy: { face: 'grin', words: ['joy', 'happy', 'glad', 'радость', 'рада', 'весело'] },
  laugh: { face: 'laugh', words: ['laugh', 'laughing', 'lol', 'funny', 'смех', 'смеюсь', 'смешно'] },
  tease: { face: 'smug', words: ['tease', 'teasing', 'smug', 'playful', 'sly', 'дразню', 'хитро', 'игриво', 'ехидно'] },
  curious: { face: 'look', words: ['curious', 'interested', 'wonder', 'любопытно', 'интересно'] },
  surprise: { face: 'wide', words: ['surprise', 'surprised', 'shock', 'wow', 'удивление', 'удивлена', 'ого'] },
  excited: { face: 'grin', words: ['excited', 'hyped', 'thrilled', 'восторг', 'в восторге', 'азарт'] },
  calm: { face: 'calm', words: ['calm', 'neutral', 'focused', 'спокойно', 'спокойна', 'сосредоточена'] },
  shy: { face: 'aside', words: ['shy', 'embarrassed', 'flustered', 'смущена', 'смущение'] },
  sad: { face: 'aside', words: ['sad', 'upset', 'sorry', 'грустно', 'грусть', 'расстроена'] },
  angry: { face: 'many', words: ['angry', 'annoyed', 'mad', 'grumpy', 'злюсь', 'зла', 'сердита', 'раздражена'] },
};

// For a voice later: how each feeling is said (rate and pitch around 1, energy 0…1). Nothing plays it yet.
export const VOICE = {
  joy: { rate: 1.06, pitch: 1.05, energy: 0.7 },
  laugh: { rate: 1.1, pitch: 1.08, energy: 0.85 },
  tease: { rate: 0.98, pitch: 1.03, energy: 0.6 },
  curious: { rate: 1.0, pitch: 1.04, energy: 0.55 },
  surprise: { rate: 1.08, pitch: 1.1, energy: 0.8 },
  excited: { rate: 1.12, pitch: 1.08, energy: 0.95 },
  calm: { rate: 0.96, pitch: 1.0, energy: 0.4 },
  shy: { rate: 0.92, pitch: 1.02, energy: 0.3 },
  sad: { rate: 0.9, pitch: 0.95, energy: 0.3 },
  angry: { rate: 1.04, pitch: 0.97, energy: 0.85 },
};

// (v61) also with single brackets or parentheses ("[feel: excited]"), the way a small brain writes it
const FEEL_TAG = /[[(]{1,2}\s*(?:feel|mood|emotion|чувство|настроение)\s*[:=]\s*([^\])\n]{1,30})[\])]{0,2}/i;

/** The feeling her brain tagged an answer with ('tease'…), or '' when there's none (or one she doesn't know). */
export function feelOf(raw) {
  const m = FEEL_TAG.exec(String(raw || ''));
  if (!m) return '';
  const word = m[1].trim().toLowerCase();
  if (FEELS[word]) return word;
  return Object.keys(FEELS).find((k) => FEELS[k].words.some((w) => word === w || word.startsWith(w))) || '';
}

/** Her face for a feeling ('' when it says nothing). */
export const faceOf = (feel) => FEELS[feel]?.face || '';

// interjections she may say twice with a hyphen ("ха-ха", "ну-ну", "м-м"): not a stutter, a sound a voice makes
const INTERJECTIONS = new Set([
  'ха', 'хе', 'хи', 'хо', 'ах', 'ох', 'эх', 'ух', 'ой', 'ай', 'эй', 'ну', 'да', 'ага', 'угу', 'м', 'мм', 'ммм', 'а', 'о', 'э', 'у', 'ого', 'ура', 'тсс', 'ш',
  'ня', 'бе', 'фу', 'хм', 'хмм', 'пф', 'так', 'ладно', 'та', 'тук', 'бип', 'кхм', 'ha', 'he', 'hi', 'ho', 'oh', 'ah', 'uh', 'mm', 'm', 'hm', 'yay', 'no', 'yes', 'la', 'na', 'ja', 'jaja', 'ой-ой',
]);
/** "ха-ха" and its kind are kept as they are by her stutter cleaning (chat.js clean). */
export const isInterjection = (word) => INTERJECTIONS.has(String(word || '').toLowerCase());

/**
 * Her shown answer, ready for a voice: { text, feel, voice } — the text with what a voice can't say taken out
 * (emoji, symbols, links shortened), her pauses kept as commas, her feeling and how to say it.
 */
// Keep file details on screen; speech only needs a readable name.
const FILE_EXT = '(?:exe|msi|msix|msixbundle|appx|dmg|pkg|deb|rpm|zip|7z|rar|tar(?:\\.gz)?|gz|pdf|docx?|xlsx?|pptx?|txt|md|csv|json|ya?ml|js|mjs|ts|py|html|css|png|jpe?g|webp|gif|svg|mp[34]|wav|ogg|flac|mkv|avi|gguf|onnx|bin)';
const FILE_NAME = new RegExp(`(?<![\\p{L}\\p{N}])([\\p{L}\\p{N}_][\\p{L}\\p{N}_.+() -]*?)\\.${FILE_EXT}(?![\\p{L}\\p{N}])`, 'giu');

function spokenFileName(value) {
  return value
    .replace(new RegExp(`\\.${FILE_EXT}$`, 'i'), '')
    .replace(/(?:[-_. ]*(?:user[-_ ]?setup|setup|installer|install|portable))?(?:[-_. ]+(?:v?\d[\w.-]*|x64|x86|arm64|win32|win64|windows|amd64))+$/i, '')
    .replace(/(?:user[-_ ]?setup|Setup|[-_ ]+(?:setup|installer|install|portable))$/, '')
    .replace(/[_]+/g, ' ')
    .trim();
}

export function forVoice(shown, raw = '') {
  const feel = feelOf(raw) || '';
  const text = String(shown || '')
    .replace(/!?\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi, '$1') // speak the readable link label
    .replace(/https?:\/\/(?:www\.)?([^/\s]+)\S*/gi, '$1') // a link: just its site
    .replace(/(?:[A-Za-z]:\\|\\\\)[^\r\n"`<>|?*]+/g, path => {
      // Stop at the file extension so the rest of the sentence survives.
      const end = new RegExp(`\\.${FILE_EXT}(?=$|[\\s"'.,!?:;)])`, 'i').exec(path);
      if (!end) return path;
      const at = end.index + end[0].length;
      return spokenFileName(path.slice(0, at).split(/[/\\]/).pop()) + path.slice(at);
    })
    .replace(FILE_NAME, value => {
      // Unquoted names with spaces can include prose: shorten each filename token,
      // preserving the preceding words verbatim.
      const split = value.lastIndexOf(' ');
      if (split >= 0 && !/\([^)]*$/.test(value.slice(0, split))) {
        return value.slice(0, split + 1) + spokenFileName(value.slice(split + 1));
      }
      return spokenFileName(value);
    })
    .replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, '')
    .replace(/\s+[—–]\s+/g, ', ') // her pause
    .replace(/[[(]{1,2}\s*(?:feel|mood|emotion|чувство|настроение)\s*[:=][^\])\n]{0,30}[\])]{0,2}/gi, '') // (v61) never read out
    .replace(/\[[^\]]{0,40}\]/g, ' ') // (v61) anything in brackets: a stage direction, not words
    .replace(/[<>{}[\]|\\^~`]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { text, feel, voice: VOICE[feel] || null };
}
