// Showing you around: short tutorials where she goes places, points at things with her finger
// and pulls faces. Each topic is a little scene: what she says (and with which face), what she
// points at, and the buttons that move it on. Anything else coming up (Claude doing something,
// you closing the panel) ends it.

const IDLE_FOR = 10 * 60 * 1000; // no wandering off while she's showing you something

export class Guide {
  constructor({ capri, panel, host, brain }) {
    this.capri = capri;
    this.panel = panel;
    this.host = host;
    this.brain = brain;
    this.waiting = null; // { token, resolve } of the panel on screen
    this.running = false;
    this.sceneId = 0;
    this.onTalk = null; // () => void: "Talk to me" picked in her menu (app.js opens her chat)
    this.custom = null; // custom.js: what she calls you, how she is, your lines
    panel.onAction = (id) => this.answer(id);
    panel.onDismiss = (msg) => {
      if (this.waiting && msg.token === this.waiting.token) this.answer(null);
    };
  }

  get t() {
    return this.brain.t.guide;
  }

  // One panel of the guide; resolves with the id of the button you click, or null if it went away.
  ask({ kind = 'info', face, line, quote, badge, actions }) {
    this.answer(null);
    const token = Symbol('guide');
    return new Promise((resolve) => {
      this.waiting = { token, resolve };
      // something more important on screen (a permission prompt, Claude's answer): no guide now
      if (!this.panel.say({
        kind, face, line, quote, badge, actions, guide: true, hold: null, token,
        onAction: (id) => this.answer(id),
      })) this.answer(null);
    });
  }

  // One of her guide's panels with a line to type in (secret: hidden as you type). Resolves with
  // { text } (what you typed), { action } (a button that ends it), or null if it went away.
  // onAction(id) true: that button did its thing, the panel stays.
  askText({ face, line, quote, secret = false, placeholder, send = this.brain.t.setup.save, tag, note, actions = [], onAction = () => false }) {
    this.answer(null);
    const token = Symbol('guide');
    return new Promise((resolve) => {
      let over = false;
      const finish = (value) => {
        if (over) return;
        over = true;
        if (this.waiting?.token === token) this.waiting = null;
        this.host.focusOverlay(false);
        resolve(value);
      };
      // like ask(): the next panel of a scene, or answer(id), ends it
      this.waiting = { token, resolve: (id) => finish(id === null ? null : { action: id }) };
      const shown = this.panel.say({
        kind: 'info', face, line, quote, guide: true, hold: null, token,
        chat: { placeholder, send, close: this.brain.t.setup.later, noteTag: tag, note, secret },
        actions,
        onAction: (id) => onAction(id) || finish({ action: id }),
        onSend: (text) => finish({ text }),
        onLeave: () => finish(null),
      });
      if (!shown) return finish(null);
      this.host.focusOverlay(true); // the keyboard, to type in it
    });
  }

  answer(id) {
    const waiting = this.waiting;
    this.waiting = null;
    waiting?.resolve(id);
  }

  ok(primary = true) {
    return [{ id: 'ok', label: this.t.ok, primary }];
  }

  // Run a scene: she stays put meanwhile, and stops pointing at the end whatever happened.
  // A new scene ends the one that was on (its panel goes, it returns); only the last one cleans up.
  async scene(play) {
    const { capri } = this;
    const id = ++this.sceneId;
    this.answer(null);
    capri.stopPointing(); // whatever the last scene was showing
    if (capri.stowed) {
      this.host.setConfig({ visible: true });
      await capri.unstow();
    }
    capri.wake();
    this.running = true;
    capri.nextMove = capri.nextGaze = performance.now() + IDLE_FOR;
    try {
      await play();
    } finally {
      if (id === this.sceneId) {
        this.running = false;
        capri.stopPointing();
        capri.nextMove = performance.now() + 30000;
        capri.nextGaze = performance.now() + 60000;
        if (this.panel.current?.token) this.panel.hide();
      }
    }
  }

  // ---------- topics ----------

  // First launch: a short hello and where to find her menu.
  async welcome() {
    await this.scene(async () => {
      const w = this.brain.t.welcome;
      this.capri.perform('curious', this.capri.towardCenter());
      await this.ask({ face: 'grin', line: w.hi, quote: w.menu, actions: [{ id: 'ok', label: w.ok, primary: true }] });
      this.host.setConfig({ welcomed: true });
    });
  }

  // ---------- helpers ----------

  until(find, max) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      const look = () => {
        const found = find();
        if (found || performance.now() - t0 > max) resolve(found || null);
        else setTimeout(look, 100);
      };
      look();
    });
  }
}
