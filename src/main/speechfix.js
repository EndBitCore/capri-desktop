'use strict';
const { normalizeMusicSpeech } = require('./song-request');

// What her Russian ears wrote, put right before anyone reads it: numbers said in words become digits ("тридцать
// четыре" -> 34, "две тысячи двадцать шесть" -> 2026) and the English names everybody says in Russian come back
// in English, whatever their ending ("ютубе" -> YouTube, "дискорд" -> Discord). Her brain gets "открой YouTube",
// her plain commands and app search find it, and the chat shows what you meant.

const UNITS = { ноль: 0, нуль: 0, один: 1, одна: 1, одно: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9 };
const TEENS = { десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19 };
const TENS = { двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90 };
const HUNDREDS = { сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900 };
const THOUSAND = /^тысяч[аиу]?$/;

/** "тридцать четыре" -> "34", inside any sentence. A lone "один"/"одна" stays a word. */
function numbers(text) {
  const words = String(text).split(/(\s+)/);
  const out = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i].toLowerCase().replace(/[.,!?]+$/, '');
    const isNum = (x) => x in UNITS || x in TEENS || x in TENS || x in HUNDREDS || THOUSAND.test(x);
    if (!isNum(w)) { out.push(words[i]); i++; continue; }
    // the longest run of number words (spaces between them)
    let j = i, total = 0, chunk = 0, count = 0, last = '', tail = '';
    while (j < words.length) {
      const raw = words[j];
      const x = raw.toLowerCase().replace(/[.,!?]+$/, '');
      if (!isNum(x)) break;
      if (THOUSAND.test(x)) { total += (chunk || 1) * 1000; chunk = 0; }
      else if (x in HUNDREDS) { if (chunk % 1000 >= 100) break; chunk += HUNDREDS[x]; }
      else if (x in TENS) { if (chunk % 100 >= 10) break; chunk += TENS[x]; }
      else if (x in TEENS) { if (chunk % 100 >= 10) break; chunk += TEENS[x]; }
      else { if (chunk % 10 > 0 || (chunk % 100 >= 10 && chunk % 100 < 20)) break; chunk += UNITS[x]; }
      count++;
      last = x;
      tail = raw.slice(x.length);
      j += 2; // the word and the space after it
    }
    const value = total + chunk;
    const lone = count === 1 && /^(?:один|одна|одно)$/.test(last);
    // an ordinal right after ("двадцать шестом году"): the whole thing stays in words
    const ordinal = /^(?:перв|втор|трет|четв[её]рт|пят|шест|седьм|восьм|девят|десят|сот|тысячн)\p{L}*/iu.test(words[j] || '');
    if (lone || ordinal) { out.push(words[i]); i++; continue; }
    out.push(`${value}${tail}`);
    i = j - 1; // back to the space after the last number word
    if (i < words.length && !/^\s+$/.test(words[i])) i++;
  }
  return out.join('');
}

// [English, Russian spellings as heard]: matched as whole words with any Russian ending
const NAMES = [
  ['YouTube', 'ютуб', 'ютюб', 'ю туб'], ['Discord', 'дискорд'], ['Google', 'гугл', 'гугол'], ['Chrome', 'хром'], ['Steam', 'стим'],
  ['Spotify', 'спотифай', 'спотифи'], ['Twitch', 'твич'], ['TikTok', 'тикток', 'тик ток'], ['Telegram', 'телеграм', 'телеграмм'],
  ['WhatsApp', 'ватсап', 'вотсап', 'ватсапп'], ['Instagram', 'инстаграм', 'инста'], ['Reddit', 'реддит', 'редит'], ['GitHub', 'гитхаб'],
  ['Netflix', 'нетфликс'], ['Windows', 'виндовс', 'винда'], ['Word', 'ворд'], ['Excel', 'эксель'], ['PowerPoint', 'пауэрпоинт', 'поверпоинт'],
  ['Photoshop', 'фотошоп'], ['Blender', 'блендер'], ['Minecraft', 'майнкрафт', 'майн'], ['Roblox', 'роблокс'], ['Fortnite', 'фортнайт'],
  ['Valorant', 'валорант', 'вэлорант'], ['Dota', 'дота', 'доту', 'доте'], ['Epic Games', 'эпик геймс', 'эпик гейм'], ['OBS', 'обс'],
  ['VS Code', 'вс код', 'вскод', 'виэс код'], ['Python', 'пайтон'], ['ChatGPT', 'чат гпт', 'чатгпт', 'чат джипити'], ['Edge', 'эдж'],
  ['Firefox', 'файрфокс', 'фаерфокс'], ['Zoom', 'зум'], ['Skype', 'скайп'], ['Viber', 'вайбер'], ['NVIDIA', 'нвидиа', 'нвидия'],
  ['Notepad', 'нотпад'], ['Paint', 'пейнт', 'паинт'], ['PowerShell', 'повершелл', 'пауэршелл', 'павершел'], ['CMD', 'цмд', 'сиэмди'],
  ['Explorer', 'эксплорер'], ['Wikipedia', 'википедия', 'вики'], ['Pinterest', 'пинтерест'], ['Twitter', 'твиттер'], ['Facebook', 'фейсбук'],
  ['Counter-Strike', 'контр страйк', 'контра'], ['CS2', 'кс два', 'кс 2', 'кс'], ['GTA', 'гта', 'гэтэа'], ['Cyberpunk', 'киберпанк'],
  ['Edgerunners', 'эджраннерс', 'эджранерс'], ['Genshin', 'геншин'], ['Honkai', 'хонкай'], ['Capri', 'капри'],
];
const ENDING = '(?:а|у|е|ом|ы|ов|ам|ах|ю|и)?';
const RULES = NAMES.flatMap(([en, ...ru]) => ru.map((r) => [new RegExp(`(?<![\\p{L}\\p{N}])${r.replace(/ /g, '\\s+')}${ENDING}(?![\\p{L}\\p{N}])`, 'giu'), en]))
  .sort((a, b) => b[0].source.length - a[0].source.length); // the longer names first ("эпик геймс" before "эпик")

/** English names back in English. "Капри" stays as she's called in Russian at the start (her name, not a request). */
function names(text) {
  let s = String(text);
  for (const [re, en] of RULES) {
    if (en === 'Capri') continue;
    s = s.replace(re, en);
  }
  return s;
}

// Letters said in Russian: "си эй 159" -> "CA 159", "джи пи ти" -> "GPT", "эй ай" -> "AI". Two or more in a row
// (one alone is a word: "и", "эй", "ю"), because that's how English codes and abbreviations get dictated.
const LETTERS = {
  эй: 'A', би: 'B', си: 'C', ди: 'D', эф: 'F', джи: 'G', эйч: 'H', ай: 'I', джей: 'J', кей: 'K', эл: 'L', эм: 'M', эн: 'N',
  оу: 'O', пи: 'P', кью: 'Q', ар: 'R', эс: 'S', ти: 'T', ви: 'V', 'дабл ю': 'W', экс: 'X', икс: 'X', уай: 'Y', зед: 'Z', зет: 'Z',
};
const LETTER_RE = Object.keys(LETTERS).sort((a, b) => b.length - a.length).map((k) => k.replace(' ', '\\s+')).join('|');
const RUN = new RegExp(`(?<![\\p{L}\\p{N}])(?:${LETTER_RE})(?:\\s+(?:${LETTER_RE}))+(?![\\p{L}\\p{N}])`, 'giu');
function letters(text) {
  return String(text).replace(RUN, (run) => run.toLowerCase().split(/\s+(?!ю(?:\s|$))/).map((w) => LETTERS[w.replace(/\s+/g, ' ')] || w).join(''));
}

/** All three. */
// "найди этот акт" is "арт" (the ears hear the Russian word for a deed)
const art = (text) => String(text).replace(/(?<![\p{L}])((?:этот|эту|такой|такую|этого|данный|данную|этот же)\s+)акт(?![\p{L}])/giu, '$1арт');
const fix = (text) => names(letters(numbers(art(normalizeMusicSpeech(text)))));

module.exports = { fix, numbers, names, letters };
