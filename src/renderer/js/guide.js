const timing = { scene: 600_000, move: 30_000, gaze: 60_000 };

export class Guide {
  constructor({ capri, panel, host, brain }) {
    Object.assign(this, { capri, panel, host, brain });
    this.running = false;
    this.sceneId = 0;
    this.waiting = null;
    this.onTalk = null;
    this.custom = null;
    panel.onAction = (id) => this.answer(id);
    panel.onDismiss = ({ token }) => {
      if (token === this.waiting?.token) this.answer(null);
    };
  }

  get t() {
    return this.brain.t.guide;
  }

  ask({ kind = 'info', face, line, quote, badge, actions }) {
    return this.showStep({ kind, face, line, quote, badge, actions });
  }

  askText({ face, line, quote, secret = false, placeholder, send = this.brain.t.setup.save, tag, note, actions = [], onAction }) {
    return this.showStep({
      kind: 'info', face, line, quote, actions,
      chat: { placeholder, send, close: this.brain.t.setup.later, noteTag: tag, note, secret },
    }, onAction);
  }

  showStep(message, intercept) {
    this.answer(null);
    const token = Symbol('guide');
    const editable = Boolean(message.chat);
    return new Promise((resolve, reject) => {
      let focused = false;
      const finish = (value) => {
        if (this.waiting?.token !== token) return;
        this.waiting = null;
        if (focused) this.host.focusOverlay(false);
        resolve(value);
      };
      const choose = (id) => {
        if (this.waiting?.token !== token || (id !== null && intercept?.(id))) return;
        finish(editable && id !== null ? { action: id } : id);
      };
      this.waiting = { token, choose };
      try {
        const shown = this.panel.say({
          ...message, guide: true, hold: null, token,
          onAction: choose,
          onLeave: () => finish(null),
          ...(editable ? { onSend: (text) => finish({ text }) } : {}),
        });
        if (!shown) finish(null);
        else if (editable && this.waiting?.token === token) {
          this.host.focusOverlay(true);
          focused = true;
        }
      } catch (error) {
        if (this.waiting?.token === token) this.waiting = null;
        reject(error);
      }
    });
  }

  answer(id) {
    this.waiting?.choose(id);
  }

  ok(primary = true) {
    return [{ id: 'ok', label: this.t.ok, primary }];
  }

  async scene(play) {
    const { capri } = this;
    const id = ++this.sceneId;
    this.answer(null);
    this.running = true;
    try {
      capri.stopPointing();
      if (capri.stowed) {
        this.host.setConfig({ visible: true });
        await capri.unstow();
      }
      if (id !== this.sceneId) return;
      capri.wake();
      capri.nextMove = capri.nextGaze = performance.now() + timing.scene;
      return await play(id);
    } finally {
      if (id === this.sceneId) {
        this.running = false;
        this.answer(null);
        capri.stopPointing();
        const now = performance.now();
        capri.nextMove = now + timing.move;
        capri.nextGaze = now + timing.gaze;
        if (this.panel.current?.guide && this.panel.current.token) this.panel.hide();
      }
    }
  }

  welcome() {
    return this.scene(async (id) => {
      const { hi, menu, ok } = this.brain.t.welcome;
      this.capri.perform('curious', this.capri.towardCenter());
      await this.ask({ face: 'grin', line: hi, quote: menu, actions: [{ id: 'ok', label: ok, primary: true }] });
      if (id === this.sceneId) this.host.setConfig({ welcomed: true });
    });
  }

  async until(find, max) {
    const deadline = performance.now() + max;
    for (;;) {
      const value = find();
      if (value) return value;
      if (performance.now() > deadline) return null;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}
