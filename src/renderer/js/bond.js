// How close she is to you: her sync with you, like a neural link. It grows with the days you spend
// together, the time you're at your PC with her out, talking to her, the work Claude gets done with
// her watching, the reminders you keep. Each source counts up to so much a day, so it takes a few
// weeks to go all the way. Five stages; she tells you when you reach a new one, and it shows in what
// she says, how her chat talks to you, and how her chat talks to you.
//
// one matched), or Codex working while she watches Claude Code. A moment in front and she notices;

import { fmt, today } from './util.js';

// the xp each stage starts at; 1000 is 100 %
export const STAGES = [0, 100, 300, 550, 850];
const FULL = 1000;
// the most a day from each source
const CAPS = { day: 10, time: 18, chat: 20, click: 4, claude: 10, remind: 6, pet: 5 };
const SAVE_MS = 15000;

// How she feels right now, after something just happened between you, told to her chat so it
// answers the way she just acted (a small model needs it said plainly), and how long it lasts.
// Angry or sulking, it lasts until you say sorry (or a while).
const FEELINGS = {
  thrown: ['The desktop avatar was moved abruptly. A brief surprised undertone is enough; do not describe injury or demand an apology.', 1],
  fun: ['A playful desktop animation just happened. A light energetic undertone may fit.', 1],
  dizzy: ['Several rapid desktop movements happened. Settle down naturally; still answer the actual question.', 1],
  angry: ['Several rough desktop interactions happened. Brief irritation may colour delivery, but do not blame, punish or withhold help.', 2],
  sulk: ['An earlier desktop interaction was disappointing. Let it pass naturally; no apology or reassurance is required.', 2],
  happy: ['Your familiarity with the user increased. Use a little more ease and warmth, without inventing intimacy.', 2],
  petted: ['The pointer moved over the desktop avatar. This is a UI hover interaction, not physical contact. Do not mention touch, hair, skin, fur or wanting more attention in unrelated replies.', 0.25],
  forgiven: ['An earlier disagreement has passed. Resume normal helpful conversation.', 1],
};
// "sorry", in her five languages
const SORRY = /(?<![\p{L}])(sorry|my bad|i apologi[sz]e|pardon|d[ée]sol[ée]e?|dsl|excuse[- ]moi|je m['’]excuse|lo siento|perd[oó]n|disculpa|desculp[ae]|foi mal|прости|извини)(?![\p{L}])/iu;

export class Bond {
  constructor({ host, data }) {
    this.host = host;
    const day = today();
    this.data = { xp: 0, first: day, last: day, days: 1, streak: 1, caps: { date: day }, ...(data || {}) };
    this.away = 0;       // days since you were last together, when this run started
    this.onStage = null; // (stage) => a new stage reached
    this.mood = null;    // how she feels right now: { kind, vars, until }
    this.saveTimer = 0;
    this.arrive();
  }

  // Something just happened that she feels about (a key of FEELINGS), for a while.
  feel(kind, vars = {}) {
    this.mood = { kind, vars, until: Date.now() + FEELINGS[kind][1] * 60 * 1000 };
    this.host.mood?.(kind, 'event');
  }

  // How she feels, if it hasn't worn off: 'angry', 'sulk'…, or null.
  get feeling() {
    if (this.mood && Date.now() > this.mood.until) this.mood = null;
    return this.mood?.kind || null;
  }

  // Your message to her: an apology calms her down, when she's angry or sulking. True if it did.
  heard(text) {
    if (!['angry', 'sulk', 'dizzy', 'thrown'].includes(this.feeling) || !SORRY.test(text)) return false;
    this.feel('forgiven');
    return true;
  }

  // For her chat: how she feels right now, if anything.
  moodLine() {
    const kind = this.feeling;
    return kind && kind !== 'petted' ? `Right now: ${fmt(FEELINGS[kind][0], this.mood.vars)} This event is context only; do not bring it up unless relevant to the latest message.` : '';
  }

  get stage() {
    let stage = 0;
    STAGES.forEach((xp, i) => {
      if (this.data.xp >= xp) stage = i;
    });
    return stage;
  }

  get percent() {
    return Math.min(100, Math.floor((this.data.xp / FULL) * 100));
  }

  get days() {
    return this.data.days;
  }

  // A new day together: a little sync for it, a bit more for every day in a row.
  arrive() {
    const d = this.data;
    const day = today();
    if (d.last === day) return;
    const gap = Math.max(1, Math.round((Date.parse(day) - Date.parse(d.last)) / 86400000));
    this.away = gap;
    d.days += 1;
    d.streak = gap === 1 ? d.streak + 1 : 1;
    d.last = day;
    this.add('day', 6 + Math.min(4, d.streak - 1));
    this.save(true);
  }

  add(source, n = 1) {
    this.arrive();
    const d = this.data;
    if (d.caps.date !== today()) d.caps = { date: today() };
    const got = Math.max(0, Math.min(n, (CAPS[source] ?? 10) - (d.caps[source] || 0)));
    if (!got) return;
    d.caps[source] = (d.caps[source] || 0) + got;
    const before = this.stage;
    d.xp = Math.min(FULL, d.xp + got);
    if (this.stage > before) {
      this.save(true);
      this.onStage?.(this.stage);
    } else {
      this.save();
    }
  }

  // A little sync lost when thrown around too often. Never below the
  // stage she's at: she doesn't forget you.
  lose(n) {
    const d = this.data;
    d.xp = Math.max(STAGES[this.stage], d.xp - n);
    this.save();
  }

  save(now = false) {
    clearTimeout(this.saveTimer);
    const write = () => this.host.setConfig({ bond: { ...this.data } });
    if (now) write();
    else this.saveTimer = setTimeout(write, SAVE_MS);
  }

  // For her chat: how she is with you by now.
  persona() {
    const how = [
      'You only just met the user: curious about them, a little guarded.',
      'You know the user a little now: friendly, teasing.',
      'There is an easy rapport. A dry aside can land when the user is in the mood for banter.',
      'You have a comfortable working rhythm. You can show warmth through familiar, practical support.',
      'You are fond of this partnership. Let that show in ease and the occasional shared joke. Keep the user independent.',
    ][this.stage];
    return `${how} You have spent ${this.days} day${this.days > 1 ? 's' : ''} together.`;
  }
}
