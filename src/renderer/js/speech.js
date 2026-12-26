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
