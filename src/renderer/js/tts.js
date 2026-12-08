// Her voice (v59): her chat's answers said aloud through Fish Audio (main.js voice:say → fishvoice.js), with how
// she feels about them (her [[feel: …]] tag → Fish Audio's emotion cue). Russian or English: picked in her
// Mainframe, or "auto" (each sentence by its letters: Cyrillic → Russian). Sentences go a few at a time, the next
// one fetched while she says this one, so she starts talking soon and doesn't stop between them.
// (v60) Through her effects: lags (stutters, dropouts, digital crunch), a layer over her voice, her volume.

import { PcmBuffer } from './pcm-buffer.js';
const MAX = 260; // characters per request: a couple of sentences

/** Her text in pieces of whole sentences, each at most about MAX characters. */
export function pieces(text) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  // Sentence segmentation preserves decimal numbers and punctuation inside names.
  const sentences = [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(normalized)].map(item => item.segment.trim());
  const out = [];
  let cur = '';
  for (const sentence of sentences) {
    let rest = sentence;
    if (rest.length > MAX && cur) { out.push(cur); cur = ''; }
    while (rest.length > MAX) {
      const head = rest.slice(0, MAX + 1);
      // Prefer a clause boundary; otherwise cut at a word, never discard a prefix.
      const clauses = [...head.matchAll(/[,;:]\s+/g)];
      const clause = clauses.at(-1);
      let cut = clause && clause.index >= MAX / 2 ? clause.index + 1 : head.lastIndexOf(' ');
      if (cut < 1) cut = MAX;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (!rest) continue;
    if (cur && (cur.length + rest.length + 1 > MAX)) { out.push(cur); cur = ''; }
    cur = cur ? `${cur} ${rest}` : rest;
  }
  if (cur) out.push(cur);
  return out;

}

// ---------- (v60) her voice's effects: glitches (lags) and a layer over it, and its volume ----------

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * Her voice with lags in it, the way a construct's voice skips (a new AudioBuffer). level 0…1: how often and how hard.
 *   - a stutter: a short bit of it said again, 1–3 times (more as it goes up);
 *   - a dropout: a moment of nothing, the signal lost;
 *   - a crunch: a stretch of it squashed to a few bits and sampled down, digital.
 */
export function glitch(ctx, buf, level, { from = 150 } = {}) {
  const g = clamp01(level);
  if (g <= 0.001) return buf;
  const sr = buf.sampleRate, n = buf.length, chans = buf.numberOfChannels;
  const ms = (v) => Math.round((v / 1000) * sr);
  // where: spread over it, never in its first `from` ms (she starts clean) nor overlapping. (v61) How many: by its
  // length, a fraction of one a chance of one, so short streamed pieces get theirs too.
  const want = (n / sr) * (0.35 + 2.6 * g) * rnd(0.8, 1.2);
  const count = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
  const events = [];
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    const type = r < 0.58 ? 'stutter' : r < 0.78 ? 'drop' : 'crush';
    const len = type === 'stutter' ? ms(rnd(35, 70 + 60 * g)) : type === 'drop' ? ms(rnd(20, 40 + 50 * g)) : ms(rnd(70, 120 + 120 * g));
    if (n - len - 1 <= ms(from)) continue;
    const at = Math.floor(rnd(ms(from), n - len - 1));
    if (events.some((e) => at < e.at + e.len + ms(60) && e.at < at + len + ms(60))) continue;
    events.push({ type, at, len, reps: type === 'stutter' ? 1 + Math.floor(Math.random() * (1 + 2.4 * g)) : 0 });
  }
  events.sort((a, b) => a.at - b.at);
  const extra = events.reduce((sum, e) => sum + (e.type === 'stutter' ? e.len * e.reps : 0), 0);
  const out = ctx.createBuffer(chans, n + extra, sr);
  const fade = ms(3);
  for (let c = 0; c < chans; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    let si = 0, di = 0;
    const copy = (from, len, shape = null) => {
      for (let k = 0; k < len; k++) {
        let v = src[from + k] || 0;
        if (shape) v = shape(v, k, len);
        dst[di++] = v;
      }
    };
    const edges = (v, k, len) => v * Math.min(1, k / fade, (len - k) / fade); // no clicks at the cuts
    for (const e of events) {
      copy(si, e.at - si);
      si = e.at;
      if (e.type === 'stutter') {
        for (let r = 0; r < e.reps; r++) copy(e.at, e.len, edges);
        copy(e.at, e.len, edges);
      } else if (e.type === 'drop') {
        copy(e.at, e.len, (v, k, len) => v * (k < fade || k > len - fade ? 0.5 : 0.02)); // gone, a hiss of it left
      } else {
        const bits = Math.round(rnd(3, 5)), step = 2 / (2 ** bits), hold = Math.round(rnd(4, 9));
        let held = 0;
        copy(e.at, e.len, (v, k) => {
          if (k % hold === 0) held = Math.round(v / step) * step;
          return held * 0.9;
        });
      }
      si = e.at + e.len;
    }
    copy(si, n - si);
  }
  return out;
}

export const langOf = (text, pick = 'auto') => (['ru','en','fr','es','pt'].includes(pick) ? pick : /[а-яё]/i.test(text) ? 'ru' : 'en');

const RATE = 24000;   // (v61) Fish Audio's stream: 16-bit mono PCM at this rate (fishvoice.js)
const LEAD = 0.06;    // s: a piece is scheduled this far ahead of now
const FIRST_PREROLL = 0.16; // quick first audio; retain the larger buffer after an underrun
const PREROLL = 0.28; // s: this much of her line in before she starts it (no stutter of her own while it streams)
const ECHO_UP = 2 ** (4 / 12); // (v64) her echo, 4 semitones higher than her: a little squeakier, a second voice

/**
 * (v64) The same sound a little higher, the same length (so her echo keeps in time with her words): read faster by
 * `ratio` (higher and shorter), then stretched back with overlapping windowed grains (~40 ms).
 */
export function squeak(data, ratio = ECHO_UP) {
  const n = data.length;
  const m = Math.max(1, Math.floor(n / ratio));
  const fast = new Float32Array(m);
  for (let j = 0; j < m; j++) {
    const x = j * ratio, i = Math.floor(x), f = x - i;
    fast[j] = (data[i] || 0) * (1 - f) + (data[i + 1] || 0) * f;
  }
  const G = 1024, Hs = G >> 1, Ha = Hs / ratio;
  const out = new Float32Array(n);
  const norm = new Float32Array(n);
  for (let k = 0; k * Hs < n; k++) {
    const from = Math.floor(k * Ha), to = k * Hs;
    for (let i = 0; i < G && to + i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (G - 1));
      out[to + i] += (fast[from + i] || 0) * w;
      norm[to + i] += w;
    }
  }
  for (let i = 0; i < n; i++) if (norm[i] > 0.05) out[i] /= norm[i];
  return out;
}

export class Speaker {
  constructor({ host, onState = () => {}, onError = () => {} }) {
    this.host = host;
    this.on = false;
    this.lang = 'auto';
    this.queue = [];   // lines waiting: { sid, text, feel, lang, gen }
    this.cur = null;   // the line she's saying: + { chunks: Float32Array[], next, ended, error, offset }
    this.ahead = null; // the next line, already streaming in
    this.sources = new Set();
    this.t = 0;        // when what's scheduled ends (her AudioContext's clock)
    this.gen = 0;
    this.sid = 0;
    this.busy = false;
    this.onState = onState;
    this.onError = onError;
    this.failed = false;
    this.fx = { volume: 0.85, glitch: 0.25, layer: 0.3, pitch: 0, speed: 1 };
    this.ctx = null;
    this.items = new Map(); // sid -> line
    host.onVoiceChunk?.(({ sid, pcm }) => this.chunk(sid, pcm));
    host.onVoiceEnd?.(({ sid, error }) => this.ended(sid, error));
  }

  configure(cfg) {
    const voiceSelection = `${cfg.fishVoiceChoice || 'preset'}`;
    if (this.voiceSelection && this.voiceSelection !== voiceSelection) this.stop();
    this.voiceSelection = voiceSelection;
    const output = String(cfg.outputDeviceId || '');
    if (output !== this.outputDeviceId) {
      this.outputDeviceId = output;
      if (this.ctx?.setSinkId) this.ctx.setSinkId(output).catch(error => this.onError?.(`Устройство вывода: ${error.message}`));
    }
    // (v60) her voice's effects, 0…100 in her config; (v61) her pitch (semitones) and how fast she reads (%)
    const pct = (v, d) => (Number.isFinite(Number(v)) ? clamp01(Number(v) / 100) : d);
    this.fx = {
      volume: Number.isFinite(Number(cfg.voiceVol)) ? Math.max(0, Math.min(1.5, Number(cfg.voiceVol) / 100)) : 0.85, glitch: pct(cfg.voiceGlitch, 0.25), layer: pct(cfg.voiceLayer, 0.3),
      pitch: Number.isFinite(Number(cfg.voicePitch)) ? Math.max(-12, Math.min(12, Number(cfg.voicePitch))) : 0,
      speed: Number.isFinite(Number(cfg.voiceSpeed)) ? Math.max(0.5, Math.min(2, Number(cfg.voiceSpeed) / 100)) : 1,
    };
    if (cfg.voiceSmooth !== false) { this.fx.glitch = 0; this.fx.layer = 0; }
    this.tune();
    this.on = Boolean(cfg.voiceOn) && cfg.muted !== true;
    const nextLang = cfg.voiceLang === 'auto' ? 'auto'
      : ['ru', 'en', 'fr', 'es', 'pt'].includes(cfg.voiceLang) ? cfg.voiceLang
        : ['ru', 'en', 'fr', 'es', 'pt'].includes(cfg.lang) ? cfg.lang : 'auto';
    const languageChanged = this.lang !== nextLang;
    this.lang = nextLang;
    if (!this.on || languageChanged) this.stop();
  }

  get playing() {
    return this.busy;
  }

  // her pitch as a playback rate: higher plays faster too, so Fish Audio is asked to read slower by as much
  get rate() {
    return 2 ** (this.fx.pitch / 12);
  }

  // ---- her effects: master volume, and the echo under her voice (the layer: her words again, later and quieter) ----
  graph() {
    if (this.bus) return;
    const ctx = this.ctx || (this.ctx = new AudioContext({ sinkId: this.outputDeviceId || '' }));
    this.master = ctx.createGain();
    this.duckBus = ctx.createGain();
    this.master.connect(this.duckBus).connect(ctx.destination);
    this.bus = ctx.createGain();
    this.dry = ctx.createGain();
    this.bus.connect(this.dry).connect(this.master);
    this.delay = ctx.createDelay(1);
    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.frequency.value = 2600;
    this.feedback = ctx.createGain();
    this.wet = ctx.createGain();
    this.echoIn = ctx.createGain(); // (v64) her echo's own input: a higher copy of her goes in here, not her voice itself
    this.echoIn.connect(this.delay);
    this.delay.connect(this.lowpass);
    this.lowpass.connect(this.feedback).connect(this.delay); // each repeat quieter and darker
    this.lowpass.connect(this.wet).connect(this.master);
    this.tune();
  }

  tune() {
    if (!this.bus) return;
    const L = this.fx.layer;
    this.master.gain.cancelScheduledValues?.(this.ctx?.currentTime || 0);
    this.master.gain.value = this.fx.volume;
    this.dry.gain.value = 1;
    this.delay.delayTime.value = 0.13 + 0.12 * L;   // 130–250 ms behind her
    this.feedback.gain.value = 0.15 + 0.4 * L;      // how many times it comes back
    this.wet.gain.value = 0.55 * L;                 // under her voice, never over it
  }

  duck(on) {
    if (!this.duckBus || !this.ctx) return;
    const gain = this.duckBus.gain, now = this.ctx.currentTime;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else { gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now); }
    gain.linearRampToValueAtTime(on ? 0.18 : 1, now + (on ? 0.08 : 0.16));
  }

  /** Say `text` (feeling `feel`). force: even with her voice turned off (the Mainframe's test button). */
  say(text, feel = '', { force = false, language } = {}) {
    clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    if (!this.on && !force) return;
    const now = Date.now();
    if (!force && this.lastSpeech?.text === text && now - this.lastSpeech.at < 5000) return;
    this.lastSpeech = { text, at: now };
    this.duck(false);
    for (const piece of pieces(text)) this.queue.push({ text: piece, feel, lang: langOf(piece, language || this.lang), gen: this.gen });
    this.graph();
    this.tune();
    clearTimeout(this.idleTimer);
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (!this.cur) this.advance();
    else this.fetchAhead();
  }

  // a line's sound asked for: it starts coming in (voice:chunk)
  start(item) {
    item.sid = `${Date.now().toString(36)}-${++this.sid}`;
    item.chunks = [];
    item.pcm = new PcmBuffer();
    item.next = 0;
    item.offset = 0; // samples of it already scheduled
    item.ended = false;
    this.items.set(item.sid, item);
    this.host.voiceStream(item.sid, item.text, item.feel, item.lang, Math.max(0.5, Math.min(2, this.fx.speed / this.rate)));
  }

  fetchAhead() {
    if (!this.ahead && this.queue.length) { this.ahead = this.queue.shift(); this.start(this.ahead); }
  }

  advance() {
    const item = this.ahead || this.queue.shift();
    this.ahead = null;
    if (!item) { this.cur = null; this.settle(); return; }
    if (!item.sid) this.start(item);
    this.cur = item;
    if (!this.busy) { this.busy = true; this.onState(true); }
    this.fetchAhead();
    this.pump();
  }

  chunk(sid, pcm) {
    const item = this.items.get(sid);
    if (!item || item.gen !== this.gen) return;
    const bytes = pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm);
    item.chunks.push(...item.pcm.push(bytes));
    if (item === this.cur) this.pump();
  }

  ended(sid, error) {
    const item = this.items.get(sid);
    this.items.delete(sid);
    if (!item || item.gen !== this.gen) return;
    const tail = item.pcm.flush();
    if (tail.length) item.chunks.push(tail);
    item.ended = true;
    if (error && error !== 'cancelled' && !item.chunks.length) {
      if (!this.failed) { this.failed = true; this.onError(error); }
      this.stop();
      return;
    }
    this.failed = false;
    if (item === this.cur) this.pump();
  }

  // what's come in of her line: scheduled one after the other, through her lags and her pitch
  pump() {
    const item = this.cur;
    if (!item) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // starting fresh (nothing playing): a little of it in first, so it doesn't run dry right away
    if (this.t < now + 0.01) {
      const have = item.chunks.slice(item.next).reduce((n, c) => n + c.length, 0) / RATE;
      if (!item.ended && have < (item.offset === 0 ? FIRST_PREROLL : PREROLL)) return;
      this.t = now + LEAD;
    }
    while (item.next < item.chunks.length) {
      const data = item.chunks[item.next++];
      item.chunks[item.next - 1] = null; // consumed PCM no longer needs a second copy in the queue
      if (!data.length) continue;
      let buf = ctx.createBuffer(1, data.length, RATE);
      buf.copyToChannel(data, 0);
      buf = glitch(ctx, buf, this.fx.glitch, { from: item.offset < RATE * 0.15 ? 150 : 0 });
      item.offset += data.length;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = this.rate;
      src.connect(this.bus);
      // (v64) her echo: the same piece, a little higher (squeak), into the echo only (under her voice)
      let echo = null;
      if (this.fx.layer > 0.001) {
        const up = ctx.createBuffer(1, buf.length, buf.sampleRate);
        up.copyToChannel(squeak(buf.getChannelData(0)), 0);
        echo = ctx.createBufferSource();
        echo.buffer = up;
        echo.playbackRate.value = this.rate;
        echo.connect(this.echoIn);
        echo.start(this.t);
        this.sources.add(echo);
        echo.onended = () => { this.sources.delete(echo); try { echo.disconnect(); } catch { /* gone */ } echo.buffer = null; this.settle(); };
      }
      src.start(this.t);
      this.t += buf.duration / this.rate;
      this.sources.add(src);
      // (v82) let go of at once: a played piece stayed wired to her effects with its sound in it until the next
      // clean-up, and a long talk piled up hundreds of them
      src.onended = () => { this.sources.delete(src); try { src.disconnect(); } catch { /* gone */ } src.buffer = null; this.settle(); };
    }
    if (item.ended) this.advance(); // all of it scheduled: the next line goes right after it
  }

  // nothing left to say and nothing still sounding: she's quiet
  settle() {
    if (this.cur || this.sources.size || this.ahead || this.queue.length) return;
    if (this.busy) { this.busy = false; this.onState(false); }
    this.idle();
  }

  // (v82) quiet for a while: her sound engine is put to sleep (it ran, and kept its thread busy, from her first word
  // until she was closed); her next word wakes it (say)
  idle() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.cur || this.sources.size || this.ahead || this.queue.length) return;
      if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {});
    }, 30000);
  }

  /** Quiet now: what she was saying stops, and what was still to come is dropped. */
  stop() {
    clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    this.duck(false);
    this.master?.gain.cancelScheduledValues?.(this.ctx?.currentTime || 0);
    this.gen++;
    // Mute the delay tail too, not just the already scheduled sources.
    if (this.master) this.master.gain.value = 0;
    if (this.feedback) this.feedback.gain.value = 0;
    if (this.wet) this.wet.gain.value = 0;
    for (const item of [this.cur, this.ahead]) if (item?.sid && !item.ended) this.host.voiceCancel(item.sid);
    this.items.clear();
    this.queue = [];
    this.cur = null;
    this.ahead = null;
    for (const src of this.sources) { try { src.stop(); } catch { /* not started */ } try { src.disconnect(); } catch { /* gone */ } }
    this.sources.clear();
    this.t = 0;
    if (this.busy) { this.busy = false; this.onState(false); }
  }
  fadeStop() {
    if (this.fadeTimer) return;
    if (!this.busy || !this.master || !this.ctx) return this.stop();
    clearTimeout(this.fadeTimer);
    const gain = this.master.gain;
    const now = this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + 0.12);
    this.fadeTimer = setTimeout(() => this.stop(), 130);
  }
}
