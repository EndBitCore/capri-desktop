// (v82) She watches your screen and comments on it, live: while you play (Settings › Watch › "Comments: in games") or
// all the time ("always"). Every so often — and only when the screen has changed since her last look — a picture of
// it goes to her eyes (the same brain that answers her chat) with one job: react to what is happening right now, in
// a sentence, like a friend watching over your shoulder. She says it aloud when her voice is on, and shows it in her
// bubble when she's on screen. Nothing to say: she says nothing. Never while you're talking with her.

import { clean, mood } from './chat.js';
import { feelOf } from './speech.js';

const TICK_MS = 5000;
const GAME_SETTLE_MS = 15000; // a game in front this long before her first word about it
const KEEP = 5;               // her last comments, given back to her so she doesn't repeat herself

const prompt = ({ game, said, lang }) => [
  game
    ? `This is a live frame of the user's screen: they are playing ${game} right now. You are watching them play, like a friend on the couch or a co-streamer.`
    : 'This is a live frame of the user\'s screen right now. You are watching over their shoulder, like a friend sitting next to them.',
  'You yourself are cut out of the picture (a plain patch of colour): never talk about that patch.',
  game
    ? 'Comment on ONE concrete visible state after it has settled: low health, the score, a boss, loot, a menu or a loading screen. Do not narrate an action as it happens or claim an event has just occurred.'
    : 'React to ONE concrete thing you really see (the app, a title, a picture, a line of text, an error message): curious, playful or helpful. If it is an error message, say in plain words what it means.',
  'ONE short spoken sentence, at most 18 words, talking to them. Not a caption, not a description of the screen, no "I see…", no lists, no emoji, no quotes.',
  'Never narrate a completed action in real time. If an event has already happened, mention it only later as a retrospective comment when relevant; otherwise say SKIP.',
  'Never read out anything private (passwords, bank details, private messages, addresses).',
  said.length ? `You already said these, so say something different or about something new:\n${said.map((s) => `- ${s}`).join('\n')}` : '',
  'If nothing notable is happening or nothing changed since your last comment, answer with exactly: SKIP',
  lang,
].filter(Boolean).join('\n');

export class Commentary {
  constructor({ host, capri, panel, brain, chat, pc, vc, guide }) {
    Object.assign(this, { host, capri, panel, brain, chat, pc, vc, guide });
    this.mode = 'off';
    this.every = 300;
    this.lastAt = 0;
    this.busy = false;
    this.said = [];
    this.blind = false;  // her brain has no eyes: said once, then quiet until her settings change
    this.fails = 0;
    this.timer = null;
  }

  configure(cfg) {
    const mode = cfg.ambientChatter !== 'rare' ? 'off' : ['games', 'always'].includes(cfg.commentary) ? cfg.commentary : 'off';
    const every = [20, 45, 90, 180, 300, 600].includes(cfg.commentEvery) ? cfg.commentEvery : 300;
    const key = `${mode}|${cfg.ambientChatter}|${cfg.provider}|${cfg.chatModel}|${cfg.brainModel}`;
    if (key !== this.key) { this.blind = false; this.fails = 0; }
    this.key = key;
    this.mode = mode;
    this.every = Math.max(300, every);
    this.lastWhy = null;
    if (mode === 'off') { clearInterval(this.timer); this.timer = null; return; }
    this.timer ||= setInterval(() => this.tick(), TICK_MS);
  }

  // what windows.ps1 sees (app.js): the game in front, if one — kept here too, so it works with "React to my PC" off
  onWindows({ game = null } = {}) {
    if (game === this.playing?.name) return;
    this.playing = game ? { name: game, since: Date.now() } : null;
  }

  // the game in front, when you've been in it a moment
  get game() {
    const g = this.playing;
    return g && Date.now() - g.since >= GAME_SETTLE_MS ? g.name : null;
  }

  // not now: you're talking with her, she's talking, or she's in the middle of something. The reason, in a word, or ''.
  // (v91) `document.hidden` is gone from here: with a game in front of her window Windows reports her window hidden,
  // so she fell silent in exactly the case "Comments: in games" is for.
  busyWhy() {
    if (this.panel.lastUserAt && performance.now() - this.panel.lastUserAt < 300000) return 'недавно говорили';
    if (this.panel.ambientMode === 'rare' && performance.now() - this.panel.ambientLastAt < 300000) return 'пауза между репликами';
    if (this.busy) return 'уже смотрю';
    if (this.blind) return 'мозг без зрения';
    if (this.chat.open || this.chat.turn) return 'разговор с тобой';
    if (this.guide?.running) return 'идёт обучение';
    if (this.vc?.speaking) return 'говорю вслух';
    if (this.capri.mode === 'alert' || this.capri.dormant) return 'не до того';
    if (this.capri.stowed && this.vc?.hushed?.()) return 'свёрнута и молчит'; // (v83) folded away, set to keep quiet
    if (this.panel.visible && !this.mine) return 'на экране её реплика'; // something else of hers is on screen
    return '';
  }

  get free() {
    return !this.busyWhy();
  }

  // said in her Log once per reason, so "she doesn't comment" is never a mystery
  why(line) {
    if (this.lastWhy === line) return;
    this.lastWhy = line;
    this.host.thought?.('note', `комментарии: ${line}`);
  }

  async tick() {
    if (this.mode === 'off') return;
    const why = this.busyWhy();
    if (why) return this.why(why);
    const game = this.game;
    if (this.mode === 'games' && !game) return this.why(this.playing ? 'жду, пока игра побудет впереди' : 'игры впереди нет (режим «в играх»)');
    const wait = this.every * 1000 * Math.min(4, 1 + this.fails); // her brain failing: further apart
    if (Date.now() - this.lastAt < wait) return;
    this.why('');
    this.busy = true;
    this.lastAt = Date.now();
    try {
      const snap = await this.host.lookWatch?.({});
      if (!snap?.ok) return this.why(`не вижу экран (${snap?.error || 'нет картинки'})`);
      if (snap.same || !snap.id) return this.why('экран не менялся');
      const res = await this.host.lookSay({
        id: snap.id, persona: this.chat.lookPersona(), maxTokens: 90, describeFirst: true, // (v97) looked at plainly first
        prompt: prompt({ game: game || snap.game, said: this.said, lang: this.chat.languageNote() }),
      });
      if (!res?.ok) {
        if (res?.code === 'novision') {
          this.blind = true;
          const ru = this.brain.lang === 'ru';
          this.panel.say({ kind: 'info', face: 'aside', hold: 9000, line: ru ? 'Комментировать экран не могу: у моего мозга нет глаз. Нужна модель со зрением (Gemma 4).' : 'I can’t comment on your screen: my brain has no eyes. It needs a model that sees (Gemma 4).' });
        } else { this.fails++; this.why(`мозг не ответил (${res?.error || 'ошибка'})`); }
        return;
      }
      this.fails = 0;
      const text = clean(res.text, this.brain.lang).replace(/^["“«]\s*|\s*["”»]$/g, '').trim();
      if (!text || /^\W*skip\W*$/i.test(text) || /\bSKIP\b/.test(text)) return this.why('нечего сказать про этот экран');
      // still free once her brain has answered (you may have started talking to her meanwhile)
      this.busy = false;
      if (!this.free) return;
      this.say(text, feelOf(res.text));
    } catch (err) {
      this.fails++;
      this.why(`сбой: ${err?.message || err}`);
    } finally {
      this.busy = false;
    }
  }

  say(text, feel = '') {
    const message = { kind: 'info', badge: 'LIVE', face: mood(text, feel), line: text, hold: Math.min(9000, Math.max(3500, 1800 + text.length * 55)), aside: true, ambient: true };
    if (this.capri.stowed || this.capri.hidden) {
      if (!this.panel.allowAmbient(message)) return;
    } else if (!this.panel.say(message)) return;
    this.said.push(text);
    if (this.said.length > KEEP) this.said.shift();
    this.chat.seen = { text, at: Date.now() };
    this.host.thought?.('note', `комментарий к экрану: ${text}`);
    this.vc?.comment?.(text, feel);
    if (this.capri.stowed || this.capri.hidden) return; // put away for your game: her voice only
    this.mine = true;
    // aside: not a line of the conversation (a comment every minute would push your real talk out of her memory)
    const hold = message.hold;
    clearTimeout(this.mineTimer);
    this.mineTimer = setTimeout(() => { this.mine = false; }, hold + 600);
  }
}
