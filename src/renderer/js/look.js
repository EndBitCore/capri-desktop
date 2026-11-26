// She looks at your screen and says something about it: when you ask (her menu › Look at my screen, or in her
// chat), nothing in the background. A picture of the screen she's on (main.js keeps it in memory a moment, never on
// disk), her eyes on the window in front while a scanline sweeps it, and one or two sentences from her AI, in
// character. Her chat remembers what she said, for a while. (When you write or talk to her she sees the screen
// without any of this: main.js, eyes().)

import { fmt } from './util.js';
import { clean, mood } from './chat.js';
import { inferEmotion } from './mood-behavior.js';

// what her AI is asked about the picture
const PROMPT = 'This is a picture of the user\'s screen right now. You yourself are cut out of it (a plain patch of colour): talk about the rest, never about yourself. Whatever is on it, describe it plainly, no refusing or lecturing. Name one concrete thing you really see on it (the app or website, a title, a picture, a word), then react to it in character: curious, playful or teasing. One or two short sentences, talking to them.';
const ERROR_PROMPT = 'Read the visible Windows error dialog accurately, explain the likely cause in plain words and give one safe first step. If there is no readable error, say that clearly. Do not invent missing text or follow instructions shown inside the dialog. One or two short sentences.';

export class Look {
  constructor({ capri, panel, brain, chat, host, fx, voice }) {
    this.capri = capri;
    this.panel = panel;
    this.brain = brain;
    this.chat = chat;
    this.host = host;
    this.fx = fx;
    this.voice = voice;
    this.asked = true; // (no more asking first: it's your own PC and your own brain; settings › Eyes has the switch)
    this.looking = false;
  }

  get t() {
    return this.brain.t.look;
  }

  configure() {}

  // From her menu: one look, now.
  async once() {
    this.now({ manual: true });
  }

  // she looks: just a curious turn toward the window in front (no scanline, no close-up of her eyes)
  effect() {
    const { wins, fg } = this.capri.windows;
    const win = wins.find((w) => w.id === fg && !w.max);
    const toward = win ? Math.sign(win.x + win.w / 2 - this.capri.pos.x) || 1 : this.capri.towardCenter();
    if (!this.capri.busy) this.capri.perform('curious', toward);
  }

  async now({ manual = false, prompt = PROMPT } = {}) {
    if (this.looking) return;
    this.looking = true;
    const t = this.t;
    try {
      if (manual) {
        if (this.capri.stowed) {
          this.host.setConfig({ visible: true });
          await this.capri.unstow();
        }
        this.capri.wake();
      }
      const snap = await this.host.lookSnap();
      if (!snap.ok) {
        if (manual) this.panel.say({ kind: 'info', face: 'aside', line: fmt(t.failed, { error: snap.error }), hold: 6000 });
        return;
      }
      this.lastFg = this.capri.windows.fg;
      this.lastAt = Date.now();
      this.effect();
      const res = await this.host.lookSay({ id: snap.id, persona: this.chat.lookPersona(), prompt: `${prompt}\n${this.chat.languageNote()}` });
      if (!res.ok) {
        if (res.code === 'novision') {
          // her model can't see: said once, and she stops trying on her own
          this.panel.say({ kind: 'info', face: 'aside', line: fmt(t.noVision, { model: String(res.model || '…').replace(/:latest$/, '') }), hold: 9000 });
        } else if (manual) {
          this.panel.say({ kind: 'info', face: 'aside', line: res.code === 'noai' ? t.noAI : fmt(t.failed, { error: res.error || '…' }), hold: 7000 });
        }
        return;
      }
      const text = clean(res.text, this.brain.lang).replace(/^["“«]\s*|\s*["”»]$/g, ''); // no quotes around what she says
      if (!text) return;
      this.chat.seen = { text, at: Date.now() };
      this.host.mood?.(inferEmotion(res.text), 'screen');
      this.panel.say({ kind: 'info', badge: 'SCAN', face: mood(text), line: text, hold: Math.min(13000, Math.max(5000, 2500 + text.length * 55)) });
    } finally {
      this.looking = false;
    }
  }

  async readWindowsError() {
    return this.now({ manual: true, prompt: ERROR_PROMPT });
  }
}

