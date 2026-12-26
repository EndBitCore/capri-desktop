// Her hearing: your microphone (hear.js → her ears on this PC) and the glue to her chat. From her Mainframe:
//   - "In the chat": the microphone button of her chat listens, and what you say is sent to her.
//   - "Hey Capri": she listens all the time, and wakes up when you say her name.
//   - "Hear my PC": she also listens to what your PC plays (a video, a call) and remembers what was said.

import { Hear, wakeRest, stopRequest } from './hear.js';
import { fmt } from './util.js';

const T = {
  en: {
    mic: 'Talk (microphone)', need: 'To hear you, I need my ears.',
    needHow: 'A speech-recognition model of {size}, downloaded once. After that everything stays on your PC: the sound never leaves it.',
    get: 'Download them', later: 'Later', down: 'Downloading my ears…', unpack: 'Setting them up…',
    progress: '{done} / {total} MB · {percent}%', ready: 'I can hear you! Talk to me.', failed: 'My ears glitched:',
    denied: 'Windows won’t let me use the microphone. Settings › Privacy › Microphone.', nomic: 'I can’t find a microphone.',
    unsupported: 'My ears don’t know your language yet.', cancel: 'Cancel', heard: 'Listening…', wakeHint: 'Say “Hey Capri” whenever you want to talk.',
    pcFailed: 'I can’t hear your PC’s sound:',
  },
  ru: {
    mic: 'Говорить (микрофон)', need: 'Чтобы тебя слышать, мне нужны мои уши.',
    needHow: 'Модель распознавания речи, {size}, скачивается один раз. Дальше всё остаётся на твоём ПК: звук никуда не уходит.',
    get: 'Скачать', later: 'Позже', down: 'Скачиваю свои уши…', unpack: 'Устанавливаю…',
    progress: '{done} / {total} МБ · {percent} %', ready: 'Я тебя слышу! Говори.', failed: 'Мои уши сбоят:',
    denied: 'Windows не даёт мне доступ к микрофону. Параметры › Конфиденциальность › Микрофон.', nomic: 'Не нахожу микрофон.',
    unsupported: 'Мои уши пока не знают твой язык.', cancel: 'Отмена', heard: 'Слушаю…', wakeHint: 'Скажи «Эй, Капри», когда захочешь поговорить.',
    pcFailed: 'Не получается слышать звук ПК:',
  },
};

const mb = (bytes) => Math.round(bytes / 1048576);
const WAKE_REPLY_MS = 15000;
// a spoken yes or no to her "can I?"
export const YES = /^(?:да|ага|угу|конечно|давай|можно|делай|выполняй|yes|yeah|yep|sure|ok(?:ay)?|do it|go ahead|oui|vas-y|sí|si|claro|sim|pode)(?![\p{L}])/iu;
export const NO = /^(?:нет|не надо|не нужно|отмена|стоп|no|nope|don't|cancel|stop|non|não|nao)(?![\p{L}])/iu;

export class Listen {
  constructor({ host, panel, guide, chat, brain }) {
    this.host = host;
    this.panel = panel;
    this.guide = guide;
    this.chat = chat;
    this.brain = brain;
    this.mode = 'off'; // 'off' | 'chat' | 'wake'
    this.configured = false;
    this.ready = false;
    this.ensuring = null;
    this.downloading = false;
    this.hear = new Hear({
      host,
      onText: (text) => { this.lastVoice = Date.now(); this.heard(text); },
      onState: (state) => {
        if (state === 'hearing' || state === 'off') this.lastVoice = Date.now();
        const waiting = this.mode === 'wake' && !this.wakeChat && !this.wakePending && !this.dictating;
        this.panel.setMic(state !== 'off' && waiting ? 'wake' : state);
        if (state === 'off' && this.dictating) this.dictate(null); // the mic went (unplugged, the button): dictation ends
        if (!this.dictating) this.panel.setPlaceholder(state === 'off' || waiting ? null : this.t.heard);
      },
      onLevel: (level) => {
        this.panel.setMicLevel(level);
        if (this.dictating === 'mf' && performance.now() - (this.mfLevelAt || 0) >= 60) {
          this.mfLevelAt = performance.now(); this.host.dictateMf?.({ level });
        }
      },
    });
    // (v91) you started talking: her brain reads her prompt and the conversation now, while you finish your sentence,
    // so when your words land it only has the new ones to read. The single biggest wait in a live talk on this PC.
    this.hear.onVoice = () => this.readAhead();
    // A short call of her name needs less trailing silence than a dictated sentence.
    this.hear.fastEndpoint = () => this.mode === 'wake' && !this.wakeChat && !this.wakePending && !this.dictating && !this.chat.open;
    this.hear.onError = (error) => { if (Date.now() - (this.lastHearError || 0) < 15000) return; this.lastHearError = Date.now(); this.say(`${this.brain.lang === 'ru' ? 'Ошибка распознавания речи' : 'Speech recognition failed'}: ${error}`); };
    this.hear.onUnexpectedStop = () => {
      if (this.mode !== 'wake') return;
      this.say(this.brain.lang === 'ru' ? 'Микрофон отключился. Пробую подключить его снова.' : 'Microphone disconnected. Trying to reconnect.');
      setTimeout(() => { if ((this.mode === 'wake') && !this.hear.on) this.begin(false); }, 1000);
    };
    // the PC's own sound: what's said goes to her memory of the last minutes (main.js), never to her chat
    this.pc = new Hear({ host, source: 'pc', onText: (text) => host.pcHeard(text), onState: () => {}, onLevel: () => {} });
    this.pcOn = false;
    this.quietWhenStowed = () => false;
    panel.onMic = () => this.dictate(this.dictating === 'chat' ? null : 'chat');
    panel.onVoiceStop = () => this.dictating ? this.dictate(null) : this.cancelVoice();
    panel.onVoiceCancel = () => this.cancelVoice();
    this.dictating = null; // (v95) 'chat': what you say goes into her chat's line; 'pc': typed into the window in front
    host.onEarsProgress((p) => this.progress(p));
  }

  get t() {
    return T[this.brain.lang] || T.en;
  }

  get micLabel() {
    // shown whether or not "Listen" is turned on in Settings: the button itself always works now (toggle())
    return this.t.mic;
  }

  // (v91) her brain reads her prompt ahead (llm.prewarm, cached): while you are still speaking, and again once she has
  // finished answering, so the next turn starts from a prompt her brain has already read. At most once every 2 s, and
  // never while she is answering (her brain is busy with that anyway).
  readAhead() {
    if (this.mode === 'wake' && !this.wakeChat && !this.wakePending) return;
    if (this.mode === 'off' || this.chat?.turn || this.chat?.agent) return;
    const now = Date.now();
    if (now - (this.readAt || 0) < 2000) return;
    this.readAt = now;
    try { this.chat?.prewarm?.(); } catch { /* her brain isn't up: nothing to read ahead */ }
  }

  configure(cfg) {
    const tune = { sens: cfg.earsSens, pause: cfg.earsPause, clean: cfg.earsClean !== false, micId: cfg.micId || '', gate: Number(cfg.micGate) || 0, boost: Number(cfg.micBoost) || 100, echo: cfg.micEcho == null ? cfg.earsClean !== false : cfg.micEcho !== false };
    if (this.hear.tune(tune)) {
      this.hear.stop();
      if (this.mode === 'wake') this.begin(true);
    }
    this.pc.tune({ sens: cfg.earsSens, pause: cfg.earsPause });
    this.setPc(false); // ("Hear my PC" is gone: it only ever caught other people's voices from calls)
    this.wakeWords = cfg.listen === 'custom' ? (Array.isArray(cfg.wakeWords) ? cfg.wakeWords : []) : null;
    const mode = ['custom', 'wake'].includes(cfg.listen) ? 'wake' : 'off';
    const wakeSignature = JSON.stringify(this.wakeWords);
    const changed = mode !== this.mode;
    const namesChanged = wakeSignature !== this.wakeSignature;
    this.wakeSignature = wakeSignature;
    this.mode = mode;
    if (changed || namesChanged) {
      this.wakeChat = false; this.wakePending = false;
      this.awaitingVoiceReply = false; this.wakeReplyUntil = 0;
      this.hear.replyPauseUntil = 0;
    }
    // at launch she only starts listening if her ears are already in: a download is offered when you pick it
    const asked = this.configured;
    this.configured = true;
    if (!changed) return;
    if (mode === 'off') return this.hear.stop();
    if (mode === 'wake') return this.begin(asked);
  }

  async setPc(on) {
    if (on === this.pcOn) return;
    this.pcOn = on;
    if (!on) return this.pc.stop();
    if (!(await this.ensureEars(true))) { this.pcOn = false; return; }
    if (!(await this.pc.start())) {
      this.pcOn = false;
      this.say(`${this.t.pcFailed} ${this.pc.error}`);
    }
  }

  async begin(asked) {
    this.lastVoice = Date.now(); // the silence counts from when the mic comes on
    if (!(await this.ensureEars(asked))) return false;
    const ok = await this.hear.start();
    if (!ok && this.hear.error) this.say(this.hear.error === 'denied' ? this.t.denied : this.hear.error === 'nomic' ? this.t.nomic : `${this.t.failed} ${this.hear.error}`);
    return ok;
  }

  async toggle() {
    if (this.mode === 'wake') {
      this.wakePending = false;
      this.wakeChat = !this.wakeChat;
      if (this.hear.on && this.wakeChat) { this.panel.setMic('listening'); return; }
      if (this.hear.on) this.hear.stop();
      return this.begin(true);
    }
    if (this.hear.on) return this.hear.stop();
    // the mic button in her chat is a click, not a setting: it listens once no matter what "Listen" is set
    // to in her Settings (even "off") — it used to silently do nothing there, which looked like a broken mic
    await this.begin(true);
  }

  cancelVoice() {
    this.wakeChat = false;
    this.wakePending = false;
    this.dictationGeneration = (this.dictationGeneration || 0) + 1;
    this.hear.stop(); // Discards buffered audio and invalidates pending transcription.
    this.dictate(null);
    if (this.mode === 'wake') this.begin(false);
  }

  chatOpened() {
    // Opening a text chat never opens a microphone. Automatic capture is owned
    // by configure(); the mic button and dictation are explicit user actions.
  }

  chatClosed() {
    this.awaitingVoiceReply = false;
    this.wakeReplyUntil = 0;
    if (this.mode === 'wake' && (this.wakeChat || this.wakePending)) this.cancelVoice();
    if (this.dictating === 'chat' || this.dictationOpening?.where === 'chat') this.dictate(null);

  }

  say(line) {
    if (this.chat.open && !this.chat.turn) this.chat.interject(line, [], null);
    else this.panel.say({ kind: 'info', face: 'aside', line, hold: 6000 });
  }

  async ensureEars(ask) {
    if (this.ready) return true;
    if (this.ensuring) return this.ensuring;
    this.ensuring = this.checkEars(ask).finally(() => { this.ensuring = null; });
    return this.ensuring;
  }

  async checkEars(ask) {
    const t = this.t;
    const state = await this.host.earsStatus();
    if (state.installed) return (this.ready = true);
    if (!state.supported || !state.suggest) {
      if (ask) this.say(t.unsupported);
      return false;
    }
    if (!ask) return false;
    const size = 231897202; // GigaAM v3
    const choice = await this.offer(t.need, fmt(t.needHow, { size: `${mb(size)} MB` }), [
      { id: 'get', label: t.get, primary: true }, { id: 'later', label: t.later },
    ]);
    if (choice !== 'get') {
      if ((this.mode === 'wake') && !this.chat.open) this.panel.hide();
      return false;
    }
    this.downloading = true;
    this.working(t.down);
    const res = await this.host.earsInstall();
    this.downloading = false;
    this.panel.setProgress(null);
    if (!res.ok) {
      if (!res.cancelled) this.say(`${t.failed} ${res.error}`);
      else if (!this.chat.open) this.panel.hide();
      return false;
    }
    const installed = await this.host.earsStatus();
    this.ready = Boolean(installed.installed);
    if (!this.ready) { this.say(`${t.failed} ${this.brain.lang === 'ru' ? 'Файлы распознавания не найдены после установки.' : 'Recognition files are missing after installation.'}`); return false; }
    return true;
  }

  offer(line, quote, actions) {
    if (this.chat.open && !this.chat.turn) {
      return new Promise((resolve) => {
        this.chat.interject(`${line}\n${quote}`, actions, (id) => {
          this.panel.setActions([]);
          resolve(id);
        });
      });
    }
    return this.guide.ask({ face: 'look', line, quote, actions });
  }

  working(line) {
    const cancel = [{ id: 'cancel', label: this.t.cancel }];
    if (this.chat.open && !this.chat.turn) {
      this.chat.interject(line, cancel, () => this.host.earsCancel());
      this.panel.setProgress(0);
    } else {
      this.panel.say({
        kind: 'work', face: 'calm', guide: true, hold: null, token: Symbol('ears'),
        line, progress: 0, actions: cancel, onAction: () => this.host.earsCancel(),
      });
    }
  }

  progress(p) {
    if (!this.downloading) return;
    const t = this.t;
    if (p.phase === 'unpack') {
      this.panel.setProgress(1);
      this.panel.setQuote(t.unpack);
      return;
    }
    if (!p.total) return;
    const k = Math.min(1, p.done / p.total);
    this.panel.setProgress(k);
    this.panel.setQuote(fmt(t.progress, { done: mb(p.done), total: mb(p.total), percent: Math.floor(k * 100) }));
  }

  // (v95) Dictation: her ears write what you say instead of answering it. 'chat' — into her chat's line (Enter
  // sends it); 'pc' (Ctrl+Alt+D) — typed into whatever window is in front, where your cursor is. null: off, and her
  // ears go back to what they were doing.
  async dictate(where) {
    const ru = this.brain.lang === 'ru';
    if (!where) {
      this.dictationGeneration = (this.dictationGeneration || 0) + 1;
      if (!this.dictating) { this.host.dictateMf?.({ on: false }); return false; }
      if (this.dictationStopping) return false;
      this.dictationStopping = true;
      const was = this.dictating;
      try { await this.hear.finish(); }
      finally { this.dictationStopping = false; }
      this.dictating = null;
      this.panel.setDictate(false);
      if (was === 'chat') this.panel.setPlaceholder(null);
      this.host.dictating?.(false);
      if (was === 'mf') this.host.dictateMf?.({ on: false });
      // back as it was: her ears off unless a mode (or her open chat) keeps them on
      if (this.mode === 'wake') this.begin(false);
      if (was === 'pc') this.panel.say({ kind: 'info', face: 'calm', line: ru ? 'Диктовка выключена.' : 'Dictation off.', hold: 1800 });
      return false;
    }
    if (this.dictationOpening?.where === where) return false;
    if (this.dictating && this.dictating !== where) await this.dictate(null);
    if (where === 'chat' && !this.chat.open) await this.chat.start();
    const generation = this.dictationGeneration = (this.dictationGeneration || 0) + 1;
    const opening = this.dictationOpening = { where };
    let started;
    try { started = await this.begin(true); }
    finally { if (this.dictationOpening === opening) this.dictationOpening = null; }
    if (generation !== this.dictationGeneration) {
      if (!this.dictating && !this.dictationOpening && this.mode !== 'wake') this.hear.stop();
      return false;
    }
    if (!started) {
      if (where === 'mf') this.host.dictateMf?.({ on: false, error: this.hear.error || 'mic' });
      if (where === 'chat') this.panel.setPlaceholder(null);
      return false;
    }
    this.dictating = where;
    this.panel.setDictate(where === 'chat');
    this.host.dictating?.(true);
    if (where === 'mf') this.host.dictateMf?.({ on: true });
    else if (where === 'pc') {
      this.panel.say({ kind: 'info', face: 'look', line: ru ? 'Диктовка: говори — пишу туда, где курсор. Ctrl+Alt+D — стоп.' : 'Dictation: talk and I type where your cursor is. Ctrl+Alt+D to stop.', hold: 3500 });
    } else {
      // A stream already listening for the wake phrase does not emit another start event.
      this.panel.setMic(this.hear.state === 'hearing' ? 'hearing' : 'listening');
      this.panel.setPlaceholder(ru ? 'Диктуй — я пишу сюда…' : 'Dictate, I’m writing here…');
    }
    return true;
  }

  // (v95) a dictated phrase: tidied (a capital letter, a space) and put where it goes; "стоп диктовка" ends it
  async wrote(text) {
    let t = String(text || '').trim();
    if (/^(?:стоп|хватит|конец|выключи)\s+диктовк\p{L}*[.!]?$|^(?:stop|end)\s+dictation[.!]?$/iu.test(t)) return this.dictate(null);
    if (!t) return;
    if (this.dictating === 'chat') {
      if (!this.chat.open || !this.panel.addDictated(t)) this.dictate(null);
      return;
    }
    if (this.dictating === 'mf') { this.host.dictateMf?.({ text: t }); return; }
    const r = await this.host.dictateType?.(`${t} `);
    if (r && r.ok === false) this.panel.say({ kind: 'info', face: 'aside', line: `${this.brain.lang === 'ru' ? 'Не получилось напечатать:' : 'Couldn’t type it:'} ${r.error || ''}`, hold: 4000 });
  }

  // A sentence you said. In her chat it goes to her; with her name first, she wakes up and it goes to her too.
  async heard(text) {
    if (this.dictating) return this.wrote(text);
    if (stopRequest(wakeRest(text, this.wakeWords) ?? text)) {
      if (this.chat.pendingAsk) this.chat.answerAsk(false);
      this.resetFollowup();
      this.chat.stop({ silent: true });
      await this.host.media?.('pause');
      return;
    }
    const rest = wakeRest(text, this.wakeWords);
    const ask = this.chat.pendingAsk;
    if (ask) {
      const said = (rest ?? String(text)).trim();
      if (ask.allowText || ask.options) {
        if (!said || (this.mode === 'wake' && !this.chat.spoken && !this.wakeChat && rest === null)) return;
        if (/^(?:отмена|cancel)[.!\s]*$/iu.test(said)) return this.chat.answerAsk(null);
        const option = ask.options?.find(value => value.toLocaleLowerCase() === said.replace(/[.!?]+$/, '').toLocaleLowerCase());
        if (option || ask.allowText) return this.chat.answerAsk(option || said);
        return;
      }
      if (YES.test(said)) return this.chat.answerAsk(true);
      if (NO.test(said)) return this.chat.answerAsk(false);
    }
    if (this.mode === 'wake' && !this.wakeChat) {
      const answering = this.chat.open && !this.chat.turn && performance.now() < (this.wakeReplyUntil || 0);
      if (rest === null && !this.wakePending && !answering) return;
      if (rest === '') {
        this.wakePending = true;
        this.panel.setMic('listening');
        if (!this.chat.open) await this.chat.start({ quiet: true });
        this.panel.setMic('listening');
        return;
      }
      this.wakePending = false;
      this.wakeReplyUntil = 0;
      this.panel.setMic('wake');
    }
    if (this.mode === 'chat') {
      // her own voice coming back through the microphone (speakers, no headset) is not you talking to her
      const said = (rest === null ? String(text) : rest).trim();
      if (said.replace(/[^\p{L}\p{N}]/gu, '').length < 2) return; // a cough, a click
      if (!this.chat.open) await this.chat.start({ quiet: true });
      // (v83) you said something while she was still thinking or talking: that answer goes, yours is answered —
      // a real sentence does it, where a sound no longer does (so a cough or her echo doesn't cut her off)
      if (this.chat.open && (this.chat.turn)) { this.resetFollowup(); this.chat.stop(); }
      if (this.chat.open) this.chat.send(said, { voice: true });
      return;
    }
    const spoken = { voice: true };
    if (this.chat.open) {
      const said = rest === null ? text : rest;
      if (said) this.chat.send(said, spoken);
      return;
    }
    if (this.mode !== 'wake' || rest === null) return;
    await this.chat.start();
    if (this.chat.open && rest) this.chat.send(rest, spoken);
  }

  asked() {
    this.resetFollowup();
  }

  answerDisplayed(text) {
    if (this.mode === 'wake' && this.chat?.spoken && /[?？][»”"\s]*$/u.test(String(text || ''))) {
      this.wakeReplyUntil = performance.now() + WAKE_REPLY_MS;
    }
    setTimeout(() => this.readAhead(), 300);
  }

  resetFollowup() {
    this.wakeReplyUntil = 0;
  }
}
