// Typed on the wrong keyboard layout: "ghbdtn rfr ltkf" (привет как дела on the English one), "руддщ цщкдв" (hello
// world on the Russian one). Told apart by which letter pairs are common in each language, and turned back key by key.
// Used by her chat (your message, understood as you meant it) and her text panel ("Раскладка", Ctrl+Alt+E).

const EN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,./~QWERTYUIOP{}ASDFGHJKL:\"ZXCVBNM<>?@#$^&";
const RU = 'ёйцукенгшщзхъфывапролджэячсмитьбю.ЁЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,"№;:?';
const TO_RU = new Map([...EN].map((c, i) => [c, RU[i]]));
const TO_EN = new Map([...RU].map((c, i) => [c, EN[i]]));

// the commonest letter pairs of each language (inside words)
const RU_PAIRS = new Set('ст но то на ен ов ни ра во ко ос ал пр ро ет ли по ер ре не ка го ан ло та ри ла ел ва ле ть ит од ил от ак ор ве ол ес ем де ин ск ме ая ия ам ом ви ди ед ой ей ти те ат ин ке зд ас ел ий ую ми ры ки ги оч чт уж ет ся ль вс мо до вы ри ру ды бы ду ты сп пе ше аз мн ой вн уд ия да за из ус ые их ая'.split(' '));
const EN_PAIRS = new Set('th he in er an re on at en nd ti es or te of ed is it al ar st to nt ng se ha as ou io le ve co me de hi ri ro ic ne ea ra ce li ch ll be ma si om ur ow wh lo ay we wo el il ly us ut ho no so ac ad ag ai ca ct di ee ge go id im ke la ld mo ns oo ot pe pl po pr rs sh ss tr ts ue un up wa wi yo ok ld'.split(' '));

const RU_WORDS = new Set('я ты тебя тебе меня мне люблю любишь любит привет спасибо пожалуйста хорошо плохо хочу можно нужно знаю понимаю'.split(' '));

function pairScore(text, pairs) {
  let hits = 0;
  let all = 0;
  for (const w of String(text).toLowerCase().split(/[^a-zа-яё]+/i)) {
    for (let i = 0; i + 1 < w.length; i++) {
      all++;
      if (pairs.has(w.slice(i, i + 2))) hits++;
    }
  }
  return all ? hits / all : 0;
}

const convert = (text, map) => [...String(text)].map((c) => map.get(c) ?? c).join('');
const latinShare = (t) => (t.match(/[a-z]/gi) || []).length / Math.max(1, (t.match(/[a-zа-яё]/gi) || []).length);

/**
 * The text as it was meant, if it was typed on the wrong layout: { text, to: 'ru' | 'en' }; else null.
 * Only whole messages of one script are turned (a mixed one is left as it is), and only when the turned one reads far
 * more like its language than the typed one does like its own.
 */
export function wrongLayout(text) {
  const t = String(text || '').trim();
  const letters = (t.match(/[a-zа-яё]/gi) || []).length;
  if (letters < 4) return null;
  // links, paths and code stay as they are
  if (/https?:\/\/|www\.|[\\/]\w+[\\/]|\.(?:com|ru|org|net|exe|js|py)\b|[{}=]/i.test(t) && !/[а-яё]/i.test(t)) return null;
  const share = latinShare(t);
  if (share > 0.95) {
    const ru = convert(t, TO_RU);
    const asIs = pairScore(t, EN_PAIRS);
    const turned = pairScore(ru, RU_PAIRS);
    const words = new Set(ru.toLowerCase().split(/[^а-яё]+/i).filter(Boolean));
    const known = [...words].filter(w => RU_WORDS.has(w)).length;
    if (letters >= 6 && (known >= 3 || (known >= 2 && asIs < 0.5))) return { text: ru, to: 'ru' };
    if (turned >= 0.3 && turned > asIs + 0.15) return { text: ru, to: 'ru' };
  } else if (share < 0.05) {
    const en = convert(t, TO_EN);
    const asIs = pairScore(t, RU_PAIRS);
    const turned = pairScore(en, EN_PAIRS);
    if (turned >= 0.3 && turned > asIs + 0.15) return { text: en, to: 'en' };
  }
  return null;
}

/** Turned to the other layout regardless (asked for: "исправь раскладку"): latin → Russian, Cyrillic → English. */
export function switchLayout(text) {
  const t = String(text || '');
  return latinShare(t) >= 0.5 ? convert(t, TO_RU) : convert(t, TO_EN);
}
