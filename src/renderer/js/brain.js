import { linesFor } from './lines.js';
import { pickLine as pick, fmt, duration } from './util.js';

export class Brain {
  constructor({ panel, host, lang = 'fr' }) {
    this.panel = panel;
    this.host = host;
    this.lang = lang;
    this.custom = {};
    this.sessions = new Map();
    this.onTalk = null;
  }

  get t() {
    return linesFor(this.lang);
  }

  get busySessions() {
    return [...this.sessions.values()].filter((s) => s.working);
  }

  say(kind, line, s, extra = {}) {
    return this.panel.say({ kind, line, tag: s ? s.title || s.project : '', ...extra });
  }

  idleLine({ late = false } = {}) {
    const mine = (this.custom.myLines || []).filter(line =>
      !/^(?:тихая ночь в сети|побуду рядом,? пока ты занят)$/iu.test(line.replace(/^[\s«"“]+|[\s.!?…»"”]+$/g, '')));
    const close = this.t.bond.idle[this.bond?.stage || 0] || [];
    let line = pick(this.t.idle);
    if (mine.length && Math.random() < 0.5) line = pick(mine);
    else if (close.length && Math.random() < 0.4) line = pick(close);
    else if (late && this.t.late?.length && Math.random() < 0.25) line = pick(this.t.late);
    return fmt(line, { name: this.custom.userName || 'choom' });
  }

  // What she says when she comes online: that she missed you, after a few days away (once she
  // knows you a little), else with your name, if she knows it.
  onlineLine() {
    const away = this.bond?.away || 0;
    if (away >= 2 && this.bond.stage >= 1) return fmt(pick(this.t.bond.missed), { days: away });
    const name = this.custom.userName;
    return name ? fmt(pick(this.t.custom.onlineName), { name }) : pick(this.t.online);
  }

  // What she says when you click her. Nothing going on: her chat opens (chat.js).
  status() {
    const busy = this.busySessions;
    if (!busy.length) {
      // (v68) no line with a "talk to me" button first: her chat opens at once
      if (this.onTalk) { this.onTalk(); return; }
      this.say('idle', this.idleLine(), null, { face: pick(['calm', 'smug', 'aside']), hold: 4000 });
      return;
    }
    const s = busy.sort((a, b) => b.seen - a.seen)[0];
    const time = s.taskStart ? duration(Date.now() - s.taskStart, this.lang) : '…';
    const extra = busy.length > 1 ? ` ${fmt(this.t.sessions, { count: busy.length })}.` : '';
    this.say('work', fmt(this.t.status, { project: s.project, time }) + extra, s, { log: s.log, hold: 6000 });
  }
}
