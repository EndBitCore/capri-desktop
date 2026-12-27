// Reminders she keeps for you. You ask in her chat, in any of her languages ("rappelle-moi dans
// 20 min de sortir le linge", "remind me at 6pm to call mom", "напомни через 15 минут выключить
// духовку"): parseReminder reads when and what straight off your message, so it works the same on
// the smallest model. They're kept in her settings and survive a restart; one that came due while
// she was off, she brings up when she's back.

const TRIGGER = /(rappelle[- ]?(?:moi|nous)|fais[- ]moi penser|pense à me (?:le )?(?:rappeler|dire)|n['’]oublie pas de me (?:le )?(?:rappeler|dire)|mets[- ]moi un rappel|remind me|set (?:a|an) (?:reminder|alarm)|recu[eé]rd(?:a|e)me|recordarme|av[ií]same|pon(?:me)? un recordatorio|me lembr[ae]|lembr[ae][- ]me|me avis[ae]|cri[ae] um lembrete|напомни(?:те)?(?: мне)?|поставь напоминание)/i;

// small numbers said in words (in 5 of her languages)
const WORDS = {
  un: 1, une: 1, a: 1, an: 1, one: 1, uno: 1, una: 1, um: 1, uma: 1, один: 1, одна: 1, одну: 1,
  deux: 2, two: 2, dos: 2, dois: 2, duas: 2, два: 2, две: 2,
  trois: 3, three: 3, tres: 3, três: 3, три: 3,
  quatre: 4, four: 4, cuatro: 4, quatro: 4, четыре: 4,
  cinq: 5, five: 5, cinco: 5, пять: 5,
  dix: 10, ten: 10, diez: 10, dez: 10, десять: 10,
  quinze: 15, fifteen: 15, quince: 15, пятнадцать: 15,
  vingt: 20, twenty: 20, veinte: 20, vinte: 20, двадцать: 20,
  trente: 30, thirty: 30, treinta: 30, trinta: 30, тридцать: 30,
  quarante: 40, forty: 40, cuarenta: 40, quarenta: 40, сорок: 40,
  cinquante: 50, fifty: 50, cincuenta: 50, cinquenta: 50, пятьдесят: 50,
};
const NUM = `(\\d+(?:[.,]\\d+)?|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})`;
const UNIT = '(secondes?|seconds?|secs?|segundos?|секунд[уы]?|сек|s|minutes?|minutos?|mins?|mn|минут[уы]?|мин|m|heures?|hours?|hrs?|horas?|час(?:а|ов)?|ч|h)';
const SOON = '(?<![\\p{L}])(?:dans|in|en|em|daqui a|dentro de|через)';
// "dans 20 min", "in 1 hour and 30 minutes", "через 2 часа"
const IN = new RegExp(`${SOON}\\s+${NUM}\\s*${UNIT}(?![\\p{L}])(?:\\s*(?:et|and|y|e|и)?\\s*${NUM}\\s*${UNIT}(?![\\p{L}]))?`, 'iu');
// "dans 1h30"
const IN_HM = new RegExp(`${SOON}\\s+(\\d{1,2})\\s*h\\s*(\\d{1,2})(?!\\d)`, 'iu');
// "dans une demi-heure", "in half an hour", "через полчаса", "dans un quart d'heure"
const IN_HALF = new RegExp(`${SOON}\\s+(?:une |a |an |um |uma )?(demi[- ]heure|half an hour|media hora|meia hora|полчаса|quart d['’]heure|quarter of an hour|cuarto de hora|четверть часа)`, 'iu');
// "через час", "через минуту"
const IN_ONE = /через\s+(час|минуту)(?![\p{L}])/iu;
// "à 18h30", "at 6:30 pm", "a las 18:00", "às 18h", "в 18:00", or a bare "18h30" / "18:30" / "6pm"
const AT = /(?:(?:à|a|at|a las|a la|às|as|в|к)\s+)?(?<![\d:])(\d{1,2})(?:\s*(?:h|:|\.)\s*(\d{2})?|\s*(?:heures?|hours?|horas?|час(?:а|ов)?)\b)?\s*(a\.?m\.?|p\.?m\.?)?(?![\d\p{L}])/iu;
// words, start and end, in any alphabet (\b only knows ASCII: not "amanhã", not Cyrillic)
const word = (list, flags = 'iu') => new RegExp(`(?<![\\p{L}])(?:${list})(?![\\p{L}])`, flags);
const NOON = word('(?:(?:à|at|a|al|ao|в)\\s+)?(?:midi|noon|mediod[ií]a|meio-dia|полдень)');
const MIDNIGHT = word('(?:(?:à|at|a|al|в)\\s+)?(?:minuit|midnight|medianoche|meia-noite|полночь)');
const TOMORROW = word('demain|tomorrow|amanh[ãa]|завтра|(?<!de la\\s)mañana');
const PM = word("ce soir|du soir|de l['’]après-midi|cet après-midi|tonight|this evening|in the evening|this afternoon|in the afternoon|de la tarde|de la noche|esta tarde|esta noche|da tarde|da noite|hoje à noite|вечера|дня");
const AM = word('du matin|ce matin|in the morning|de la mañana|da manhã|de manhã|утра');
const POLITE = word("s['’]il te pla[iî]t|stp|svp|please|pls|plz|por favor|пожалуйста", 'giu');
// what comes before what to remind you of, once the rest is gone
const LEAD = new RegExp("^(?:[\\s,:;.!?-]|d['’]|qu['’]|(?:capri|de que|de|que|pour|à|to|that|about|of|for|para|pra|me|о|об|что|чтобы|мне)(?![\\p{L}]))+", 'iu');

const MAX_MS = 7 * 24 * 3600 * 1000;

function number(word) {
  if (!word) return NaN;
  const n = Number(word.replace(',', '.'));
  return Number.isFinite(n) ? n : WORDS[word.toLowerCase()] ?? NaN;
}

function unitMs(unit) {
  const u = unit.toLowerCase();
  if (/^(s|sec|secs|seconde|secondes|second|seconds|segundo|segundos|секунд|секунду|секунды|сек)$/.test(u)) return 1000;
  if (/^(h|hr|hrs|heure|heures|hour|hours|hora|horas|час|часа|часов|ч)$/.test(u)) return 3600 * 1000;
  return 60 * 1000;
}

// When, read off text: { at (ms), spans: the parts of the text that said it }, or null.
function relativeDelay(text) {
  const compact = IN_HM.exec(text);
  if (compact) return { delay: (Number(compact[1]) * 60 + Number(compact[2])) * 60000, match: compact };

  const duration = IN.exec(text);
  if (duration) {
    const first = number(duration[1]) * unitMs(duration[2]);
    const second = duration[3] && duration[4] ? number(duration[3]) * unitMs(duration[4]) : 0;
    if (Number.isFinite(first + second) && first + second > 0) return { delay: first + second, match: duration };
  }

  const fraction = IN_HALF.exec(text);
  if (fraction) {
    const minutes = /quart|quarter|cuarto|четверть/i.test(fraction[1]) ? 15 : 30;
    return { delay: minutes * 60000, match: fraction };
  }

  const single = IN_ONE.exec(text);
  if (single) return { delay: (/час/i.test(single[1]) ? 60 : 1) * 60000, match: single };
  return null;
}

function readClock(text, now) {
  const named = NOON.exec(text) || MIDNIGHT.exec(text);
  if (named) return { hour: NOON.test(named[0]) ? 12 : 0, minute: 0, match: named };

  const match = AT.exec(text);
  if (!match || Number(match[1]) > 23 || Number(match[2] || 0) > 59) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const suffix = match[0].slice(String(match[1]).length);
  const hasClockMarker = /[h:.]|heure|hour|hora|час|am|pm|a\.m|p\.m/i.test(suffix)
    || /^\s*(à|a|at|a las|a la|às|as|в|к)\s/i.test(match[0]);
  if (!hasClockMarker) return null;

  const period = (match[3] || '').toLowerCase().replace(/\./g, '');
  if (period === 'pm' && hour < 12) hour += 12;
  if (period === 'am' && hour === 12) hour = 0;
  if (!period && hour < 12) {
    if (PM.test(text)) hour += 12;
    else if (!AM.test(text) && !TOMORROW.test(text) && hour > 0) {
      const morning = new Date(now);
      morning.setHours(hour, minute, 0, 0);
      if (morning.getTime() <= now && morning.getTime() + 12 * 3600000 > now) hour += 12;
    }
  }
  return { hour, minute, match };
}

export function parseWhen(text, now = Date.now()) {
  const relative = relativeDelay(text);
  if (relative) return { at: now + relative.delay, spans: [relative.match] };

  const clockTime = readClock(text, now);
  if (!clockTime) return null;
  const date = new Date(now);
  date.setHours(clockTime.hour, clockTime.minute, 0, 0);
  const spans = [clockTime.match];
  const nextDay = TOMORROW.exec(text);
  if (nextDay) {
    date.setDate(date.getDate() + 1);
    spans.push(nextDay);
  } else if (date.getTime() <= now) {
    date.setDate(date.getDate() + 1);
  }
  return { at: date.getTime(), spans };
}

// A reminder asked for in text: { at (ms, or null if it doesn't say when), text: what to remind
// you of ('' if nothing) }, or null if it isn't asking for one.
export function parseReminder(text, now = Date.now()) {
  const trigger = TRIGGER.exec(text);
  if (!trigger) return null;
  const when = parseWhen(text, now);
  let what = text;
  for (const m of [trigger, ...(when?.spans || [])]) what = what.replace(m[0], ' ');
  what = what.replace(PM, ' ').replace(AM, ' ').replace(TOMORROW, ' ').replace(POLITE, ' ');
  what = what.replace(/\s+/g, ' ').replace(LEAD, '').replace(/[\s,;:.!?]+$/, '').trim().slice(0, 140);
  const at = when && when.at - now >= 5000 && when.at - now <= MAX_MS ? when.at : null;
  return { at, text: what };
}

// When a reminder is for, as she says it: the time, with the day if it isn't today.
export function clock(at, lang = 'en') {
  const d = new Date(at);
  const sameDay = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(lang, sameDay ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}

// The ones she keeps: [{ id, at, text, made }], saved in her settings (main.js shows them in her
// menu, where you can cancel one). onDue(reminder) when one comes due, one at a time.
export class Reminders {
  constructor({ host, list = [] }) {
    this.host = host;
    this.list = Array.isArray(list) ? list : [];
    this.onDue = null;
    this.firing = new Set();
    setInterval(() => this.check(), 1000);
  }

  sync(list) {
    if (!Array.isArray(list)) return;
    this.list = list;
    const present = new Set(list.map(item => item.id));
    for (const id of this.firing) {
      if (!present.has(id)) this.firing.delete(id);
    }
  }

  get upcoming() {
    return this.list.slice().sort((left, right) => left.at - right.at);
  }

  add(at, text, extra = {}) {
    const made = Date.now();
    const id = made.toString(36) + Math.random().toString(36).slice(2, 6);
    const item = { id, at, text, made, ...extra };
    this.list = this.list.concat(item);
    this.save();
    return item;
  }

  remove(id) {
    this.firing.delete(id);
    this.list = this.list.filter(item => item.id !== id);
    this.save();
  }

  snooze(id, ms) {
    this.firing.delete(id);
    const at = Date.now() + ms;
    this.list = this.list.map(item => item.id === id ? { ...item, at } : item);
    this.save();
  }

  save() {
    this.host.setConfig({ reminders: this.list });
  }

  check() {
    if (!this.onDue || this.firing.size) return;
    const now = Date.now();
    let next;
    for (const item of this.list) {
      if (item.at <= now && (!next || item.at < next.at)) next = item;
    }
    if (!next) return;
    this.firing.add(next.id);
    this.onDue(next);
  }
}
