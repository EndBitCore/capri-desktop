import { fmt } from './util.js';

// the services that take a key, in the order she offers them (the first two have a free tier)
const KEYED = ['groq', 'gemini', 'openrouter', 'anthropic', 'openai'];
const NAMES = { groq: 'Groq', gemini: 'Gemini', openrouter: 'OpenRouter', anthropic: 'Claude', openai: 'OpenAI' };
const ROOMY = 12 * 2 ** 30; // enough memory for the bigger model

export class Setup {
  constructor({ guide, panel, host, brain, capri, voice }) {
    this.guide = guide;
    this.panel = panel;
    this.host = host;
    this.brain = brain;
    this.capri = capri;
    this.voice = voice;
    this.onReady = null; // () => void: she can talk now, and you said you want to (app.js opens her chat)
    this.download = null;
    host.onSetupProgress((p) => this.progress(p));
  }

  get t() {
    return this.brain.t.setup;
  }

  async connect(run) {
    const readyScene = await this.guide.scene(async (scene) => {
      const startChat = await run();
      return startChat ? scene : null;
    });
    if (readyScene === this.guide.sceneId) this.onReady?.();
  }

  chat(status = null) {
    return this.connect(() => this.choose(status));
  }

  key() {
    return this.connect(async () => {
      const scene = this.guide.sceneId;
      const { provider } = await this.host.getConfig();
      if (scene !== this.guide.sceneId) return false;
      if (provider === 'custom') return this.address();
      return KEYED.includes(provider) ? this.paste(provider) : this.pickKeyed();
    });
  }

  better() {
    return this.connect(async () => {
      const scene = this.guide.sceneId;
      if (!(await this.ollamaUp()) || scene !== this.guide.sceneId) return false;
      const name = await this.pickModel(this.t.bigger);
      return name && scene === this.guide.sceneId ? this.installModel(name) : false;
    });
  }

  free() {
    return this.guide.scene(() => this.freeNow());
  }

  async installModel(name) {
    const scene = this.guide.sceneId;
    const result = await this.pull(name);
    if (scene !== this.guide.sceneId || result.error === 'stopped') return false;
    return result.ok ? this.done() : this.fail(this.t.pullFailed, result.error);
  }

  // ---------- steps ----------

  // Who answers her: why she can't talk yet if she knows, then the choice. True once she can talk.
  async choose(status) {
    const t = this.t;
    let why = '';
    if (status && !status.ok) {
      if (status.code === 'nokey') return this.paste(status.provider);
      if (status.code === 'nourl') return this.address();
      if (!status.provider || status.provider === 'capri') {
        why = ''; // her own brain: it comes down by itself, nothing to explain
      } else {
        why = `${t.failed} ${status.error}`;
      }
    }
    this.capri.perform('curious', this.capri.towardCenter());
    const id = await this.guide.ask({
      face: 'smug',
      line: t.who,
      quote: [why, this.brain.lang === 'ru'
        ? 'Выбери способ подключения или открой настройки Капри.'
        : 'Choose a connection method or open Capri settings.'].filter(Boolean).join('\n'),
      actions: [
        { id: 'online', label: t.online },
        { id: 'key', label: t.key, primary: true },
        { id: 'later', label: t.later },
      ],
    });
    if (id === 'online') return this.use('pollinations');
    if (id === 'key') return this.pickKeyed();
    return false;
  }

  // Her own brain (Gemma 4 through llama.cpp, no program to install): fetched if it isn't there yet, then hers.
  async own() {
    const scene = this.guide.sceneId;
    this.working(this.t.checking);
    const res = await this.host.ownBrain();
    if (scene !== this.guide.sceneId) return false;
    return res.ok ? this.done() : this.fail(this.t.failed, res.error || '…');
  }

  // (left from Ollama, no longer offered)
  async ollama() {
    const scene = this.guide.sceneId;
    if (!(await this.ollamaUp())) return false;
    const state = await this.host.ollamaState();
    if (scene !== this.guide.sceneId) return false;
    if (state.models?.length) {
      const res = await this.host.useProvider({ provider: 'ollama' });
      if (scene !== this.guide.sceneId) return false;
      return res.ok ? this.done() : this.fail(this.t.failed, res.error);
    }
    const name = await this.pickModel();
    return name && scene === this.guide.sceneId ? this.installModel(name) : false;
  }

  // Ollama installed (with winget, on your click) and awake. True once it answers.
  async ollamaUp() {
    const t = this.t;
    const scene = this.guide.sceneId;
    let state = await this.host.ollamaState();
    if (scene !== this.guide.sceneId) return false;
    if (state.running) return true;
    if (!state.installed) {
      if (!state.winget) {
        const id = await this.guide.ask({
          face: 'aside', line: t.noWinget, quote: t.noWingetHow,
          actions: [{ id: 'site', label: t.site, primary: true }, { id: 'later', label: t.later }],
        });
        if (id === 'site') this.host.openOllama();
        return false;
      }
      const id = await this.guide.ask({
        face: 'look', line: t.install, quote: t.installHow,
        actions: [{ id: 'install', label: t.installBtn, primary: true }, { id: 'site', label: t.site }, { id: 'later', label: t.later }],
      });
      if (id === 'site') this.host.openOllama();
      if (id !== 'install' || scene !== this.guide.sceneId) return false;
      this.working(t.installing, t.installingHow);
      const res = await this.host.installOllama();
      state = await this.host.ollamaState();
      if (scene !== this.guide.sceneId) return false;
      if (!state.installed) return this.fail(t.installFailed, res.error || '');
      if (state.running) return true;
    }
    this.working(t.waking, t.wakingHow);
    const res = await this.host.startOllama();
    if (scene !== this.guide.sceneId) return false;
    return res.ok ? true : this.fail(t.wakeFailed, t.wakeFailedHow);
  }

  // Which model to fetch: the better one first when the PC has room for it, then Ollama's free cloud
  // ones if you're signed in to it.
  async pickModel(line = this.t.model) {
    const t = this.t;
    const scene = this.guide.sceneId;
    const info = await this.host.setupInfo();
    if (scene !== this.guide.sceneId) return null;
    const models = info.ram >= ROOMY ? info.models : [...info.models].reverse();
    const cloud = info.cloud || [];
    const id = await this.guide.ask({
      face: 'look',
      line,
      quote: cloud.length ? `${t.modelHow}\n${t.cloudHow}` : t.modelHow,
      actions: [
        ...models.map((m, i) => ({ id: m.name, label: `${m.name} · ${this.size(m.bytes)}`, primary: i === 0 })),
        ...cloud.map((name) => ({ id: name, label: `${name.replace(/:cloud$/, '')} · ${t.cloudFree}` })),
        { id: 'later', label: t.later },
      ],
    });
    return models.some((m) => m.name === id) || cloud.includes(id) ? id : null;
  }

  async pull(name) {
    const t = this.t;
    const download = { token: Symbol('setup download'), cancelled: false };
    const shown = this.panel.say({
      kind: 'work', face: 'calm', guide: true, hold: null, token: download.token,
      line: fmt(t.pulling, { model: name }), quote: t.pullStart, progress: 0,
      actions: [{ id: 'cancel', label: t.cancel }],
      onAction: () => {
        if (this.download !== download || download.cancelled) return;
        download.cancelled = true;
        this.host.cancelSetup();
      },
    });
    if (!shown) return { ok: false, error: 'stopped' };
    this.download = download;
    try {
      return await this.host.pullModel(name);
    } finally {
      if (this.download === download) this.download = null;
    }
  }

  progress({ kind, completed, total }) {
    const download = this.download;
    if (kind !== 'pull' || !download || download.cancelled || this.panel.current?.token !== download.token) return;
    if (!Number.isFinite(completed) || !Number.isFinite(total) || total <= 0) return;
    const received = Math.min(total, Math.max(0, completed));
    const fraction = received / total;
    this.panel.setProgress(fraction);
    this.panel.setQuote(fmt(this.t.progress, {
      done: this.size(received), total: this.size(total), percent: Math.floor(fraction * 100),
    }));
  }

  // A service with no key needed (Pollinations): tried, then ready.
  async use(provider) {
    const scene = this.guide.sceneId;
    this.working(this.t.checking);
    const res = await this.host.useProvider({ provider });
    if (scene !== this.guide.sceneId) return false;
    return res.ok ? this.done() : this.fail(this.t.failed, res.error);
  }

  async pickKeyed() {
    const t = this.t;
    const id = await this.guide.ask({
      face: 'smug',
      line: t.which,
      quote: t.whichHow,
      actions: [...KEYED.map((p, i) => ({ id: p, label: NAMES[p], primary: i === 0 })), { id: 'back', label: t.back }],
    });
    if (id === 'back') return this.choose(null);
    return KEYED.includes(id) ? this.paste(id) : false;
  }

  paste(provider, error = '') {
    return this.configureProvider(provider, error);
  }

  address(error = '') {
    return this.configureProvider('custom', error);
  }

  async configureProvider(provider, error) {
    const custom = provider === 'custom';
    const scene = this.guide.sceneId;
    while (scene === this.guide.sceneId) {
      const t = this.t;
      const prompt = custom ? {
        line: t.address, quote: error ? `${t.failed} ${error}` : t.addressHow,
        placeholder: 'http://127.0.0.1:1234/v1', tag: 'URL', note: t.addressNote,
      } : {
        line: fmt(t.paste, { name: NAMES[provider] || provider }),
        quote: error ? `${t.keyBad} ${error}` : t.pasteHow,
        secret: true, placeholder: t.placeholder, tag: t.keyTag, note: t.keyNote,
        onAction: (id) => {
          if (id !== 'page') return false;
          this.host.keyPage(provider);
          return true;
        },
      };
      const actions = custom ? [] : [{ id: 'page', label: t.where }];
      actions.push({ id: 'other', label: t.other });
      const reply = await this.guide.askText({ ...prompt, face: error ? 'wide' : 'look', actions });
      if (scene !== this.guide.sceneId) return false;
      if (reply?.action === 'other') return this.choose(null);
      if (!reply?.text) return false;
      this.working(t.checking);
      const result = await this.host.useProvider({
        provider, [custom ? 'url' : 'key']: reply.text,
      });
      if (scene !== this.guide.sceneId) return false;
      if (result.ok) return this.done();
      error = result.error;
    }
    return false;
  }

  // Claude Code or Codex through Ollama: Ollama up, then its window.
  async freeNow() {
    const t = this.t;
    const scene = this.guide.sceneId;
    const integration = this.brain.assistant === 'codex' ? 'codex' : 'claude';
    const name = integration === 'codex' ? 'Codex' : 'Claude Code';
    const id = await this.guide.ask({
      face: 'smug', line: fmt(t.freeLine, { name }), quote: fmt(t.freeHow, { name }),
      actions: [{ id: 'go', label: t.freeBtn, primary: true }, { id: 'later', label: t.later }],
    });
    if (id !== 'go') return false;
    if (!(await this.ollamaUp()) || scene !== this.guide.sceneId) return false;
    const res = await this.host.launchThroughOllama(integration);
    if (scene !== this.guide.sceneId) return false;
    if (!res.ok) return this.fail(t.failed, '');
    this.voice.play('hello');
    this.capri.perform('hop');
    await this.guide.ask({ kind: 'done', face: 'look', line: t.freeOpened, quote: fmt(t.freeOpenedHow, { name }), actions: [{ id: 'ok', label: t.ok, primary: true }] });
    return true;
  }

  // ---------- panels ----------

  // While something runs: what she's doing, no buttons (the scene's end, or the next panel, takes it away).
  working(line, quote = '') {
    this.capri.pulse();
    this.panel.say({ kind: 'work', face: 'calm', line, quote, guide: true, hold: null, token: Symbol('setup') });
  }

  // She can talk: true if you want to now (her chat opens).
  async done() {
    this.voice.play('hello');
    this.capri.perform('hop');
    const id = await this.guide.ask({
      kind: 'done', face: 'laugh', line: this.t.ready, quote: this.t.readyHow,
      actions: [{ id: 'talk', label: this.t.talk, primary: true }, { id: 'later', label: this.t.later }],
    });
    return id === 'talk';
  }

  async fail(line, quote) {
    this.capri.hurt();
    await this.guide.ask({ kind: 'error', face: 'wide', line, quote, actions: [{ id: 'ok', label: this.t.ok, primary: true }] });
    return false;
  }

  size(bytes) {
    const gb = bytes >= 1e9;
    const n = new Intl.NumberFormat(this.brain.lang, { maximumFractionDigits: gb ? 1 : 0 }).format(gb ? bytes / 1e9 : bytes / 1e6);
    return `${n} ${gb ? this.t.gb : this.t.mb}`;
  }
}
