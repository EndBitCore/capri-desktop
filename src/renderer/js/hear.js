// Her ears: your microphone (or the PC's own sound), cut into sentences, each one turned into text by the speech
// model on this PC (src/main/ears.js). Nothing is sent anywhere.
//
// The cutting is plain loudness: speech starts when the sound rises well above the room's own
// noise, and a sentence ends after a moment of quiet. The room's noise level is learned as she goes.

// An ideal deviceId can silently select a virtual default input instead.
export function openMicrophone(micId, clean, echo = clean) {
  return navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: echo, noiseSuppression: clean, autoGainControl: false,
      ...(micId && { deviceId: { exact: micId } }) },
  });
}

const RATE = 16000;
const FRAME = 2048;               // ~128 ms
const PRE_SECONDS = 0.6;          // retain a soft first syllable even at the device's native sample rate
const HANG = 0.9;                 // seconds of quiet that end a sentence (her settings: earsPause)
const MIN_SPEECH = 0.35;          // shorter than this is a click or a cough
const MAX_SPEECH = 25;            // seconds: one sentence never runs longer
const CALIBRATE = 6;              // initial frames with faster adaptation to quiet room noise
const FLOOR = 0.012;              // never more sensitive than this, whatever the room
// her settings › Hearing › Sensitivity: how far over the room's noise a voice must rise, and the floor
export const SENSITIVITY = { low: { k: 4, floor: 0.018 }, normal: { k: 3, floor: 0.01 }, high: { k: 2.2, floor: 0.006 } };
const TAIL_AFTER_HOLD_MS = 600;   // the end of her own voice, still in the room
// (v83) her mic's threshold, set by hand (Settings › Hearing › Mic threshold): 0…100 on the same scale as the level
// meter (100 % = a level of 0.125), so the line you set is the line on the meter. 0: she learns the room by herself.
export const gateLevel = (pct) => (Number(pct) > 0 ? Math.min(100, Number(pct)) / 800 : 0);
export const METER = 8; // level shown = loudness × 8 (the meter's scale)
// (v83) cutting her off while she talks: 'clear' needs a clear phrase — this many seconds of a voice well over the
// threshold (her own voice from the speakers and a bang on the desk don't last or aren't loud enough); 'any' is
// any start of speech, as before; 'off' never (nothing is heard while she talks)
const BARGE_S = 0.3;
const BARGE_OVER = 1.8;      // …how far over the threshold that voice must be
const ECHO_RAISE = 1.6;      // while she talks, the threshold goes up this much ('clear'): her echo stays under it
const HIGHPASS_HZ = 85;      // a fan's hum, the desk, traffic: cut before anything is measured or heard

// "Hey Capri", "Капри, …", "Hola Capri": her name at the start of what you said (then what's left is
// what you asked). The model may write it Kapri or Capry.
const NAME = '(?:capri|kapri|capry|kapry|capree|kaprie|каприи?|капрі)';
const HEY = '(?:hey|hi|hello|okay|ok|yo|hé|hep|salut|coucou|bonjour|hola|oye|ei|oi|olá|привет|эй|хей|хэй|слушай|ну)';
export const WAKE = new RegExp(`^\\s*(?:${HEY}[\\s,.!?:;-]+)?${NAME}(?![\\p{L}])[\\s,.!?:;-]*(.*)$`, 'isu');

/** Does it start with her name? Null when not; else what comes after it ('' when only her name). */
export function wakeRest(text, words = null) {
  let pattern = WAKE;
  if (Array.isArray(words)) {
    const names = words.filter(w => typeof w === 'string' && w.trim()).map(w => w.trim()).sort((a, b) => b.length - a.length)
      .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
    if (!names.length) return null;
    pattern = new RegExp(`^\\s*(?:${HEY}[\\s,.!?:;-]+)?(?:${names.join('|')})(?![\\p{L}\\p{N}])[\\s,.!?:;-]*(.*)$`, 'isu');
  }
  const m = pattern.exec(String(text || ''));
  return m ? m[1].trim() : null;
}

export function stopRequest(text) {
  const said = wakeRest(text) ?? String(text || '').trim();
  return /^(?:(?:пожалуйста|please)[\s,]+)?(?:стоп|стой|останови|остановись|замолчи|хватит говорить|не говори|stop|be quiet)(?:[\s,.!?:;—–-]+(?:пожалуйста|please))?[\s,.!?:;—–-]*$/iu.test(said);
}

// what the model makes of a click or a breath
const NOISE_WORDS = /^[\s.,!?…\-–—]*(?:(?:uh+|um+|mm+|hm+|ah+|oh+|eh+|huh|you|the|a|i|и|а|э+|м+|ну)[\s.,!?…\-–—]*)?$/iu;

/** Is this text worth sending on? (False for silence, a breath, a lone filler word.) */
export function worthHearing(text) {
  const t = String(text || '').trim();
  return t.length >= 2 && !NOISE_WORDS.test(t);
}

/**
 * Plain-loudness speech detector, with no audio in it so it can be tried on its own.
 * feed(rms, seconds) says what happened: null, 'start' (speech began) or 'end' (a sentence is over).
 */
export class Gate {
  constructor({ sens = 'normal', hang = HANG, gate = 0 } = {}) {
    this.tune({ sens, hang, gate });
    this.raise = 1; // (v83) while she talks: the threshold is raised (her echo)
    this.noise = 0.004;
    this.calibrating = CALIBRATE;
    this.talking = false;
    this.loud = 0;
    this.quiet = 0;
    this.spoke = 0;
    this.total = 0;
    this.sum = 0; // loudness of the sentence so far, to tell speech from a room that's simply loud
  }

  tune({ sens = 'normal', hang = HANG, gate } = {}) {
    const s = SENSITIVITY[sens] || SENSITIVITY.normal;
    this.k = s.k;
    this.floor = s.floor;
    this.hang = Math.min(2, Math.max(0.4, Number(hang) || HANG));
    if (gate !== undefined) this.manual = gateLevel(gate);
  }

  // what a voice must rise over: the level you set by hand, or the room's own noise × her sensitivity
  get threshold() {
    const base = this.manual > 0 ? this.manual : Math.max(this.floor ?? FLOOR, this.noise * (this.k || 3));
    return base * (this.raise || 1);
  }

  reset() {
    this.talking = false;
    this.loud = this.quiet = this.spoke = this.total = this.sum = 0;
    this.cut = false;
  }

  feed(rms, seconds, hang = this.hang) {
    if (!this.talking) {
      const threshold = this.threshold;
      const calibrating = this.calibrating > 0 && !(this.manual > 0);
      if (calibrating) this.calibrating--;
      if (rms < threshold * (calibrating ? 0.7 : 1)) {
        const weight = calibrating ? 0.35 : 0.05;
        this.noise += (rms - this.noise) * weight;
      }
      this.loud = rms > threshold ? this.loud + 1 : 0;
      if (this.loud >= 2) {
        this.talking = true;
        this.quiet = 0;
        this.spoke = seconds * this.loud;
        this.total = seconds * this.loud;
        this.sum = rms * this.loud;
        return 'start';
      }
      return null;
    }
    this.total += seconds;
    this.sum += rms;
    if (rms > this.threshold * 0.7) {
      this.quiet = 0;
      this.spoke += seconds;
    } else {
      this.quiet += seconds;
    }
    if (this.quiet >= (hang || HANG)) return 'end';
    if (this.total >= MAX_SPEECH) {
      // never a pause in all that time: a long speech, or a room that's just loud. A loud room is
      // learned (the sentence is thrown away); a real speech has pauses between its words, so this is rare.
      const frames = this.total / seconds;
      this.noise = Math.max(this.noise, (this.sum / frames) * 0.6);
      this.cut = true;
      return 'end';
    }
    return null;
  }

  // was the sentence that just ended long enough to be one (and not a loud room)?
  get long() {
    return this.spoke >= MIN_SPEECH && !this.cut;
  }
}

/** (v95) how much a phrase is turned up before it's read: its peak to ~0.7, never down, at most ×6 */
export const phraseGain = (peak) => (peak > 0.001 ? Math.max(1, Math.min(6, 0.7 / peak)) : 1);

// the PC's sound: a phrase every 20 s at most, 12 s of it at most
const PC_EVERY_MS = 20000;
const PC_MAX_S = 12;

export function resamplePcm(samples, from, to = RATE) {
  if (!samples.length || !Number.isFinite(from) || from <= 0 || from === to) return samples;
  const out = new Int16Array(Math.max(1, Math.round(samples.length * to / from)));
  for (let i = 0; i < out.length; i++) {
    const pos = i * from / to, a = Math.floor(pos), b = Math.min(a + 1, samples.length - 1), f = pos - a;
    out[i] = Math.round(samples[Math.min(a, samples.length - 1)] * (1 - f) + samples[b] * f);
  }
  return out;
}

export class Hear {
  /**
   * @param host window.host
   * @param onText (text) => void, a sentence you said
   * @param onState ('off' | 'listening' | 'hearing' | 'thinking') => void
   * @param onLevel (0..1) => void, now and then
   */
  constructor({ host, onText, onState, onLevel, onSpeechStart, source = 'mic' }) {
    this.barge = 'clear';     // (v83) when your voice cuts her off: 'any', 'clear', 'off'
    this.herTalking = false;  // (v83) her voice is playing (listen.js)
    this.bargeRun = 0;
    this.gateSet = 0;
    this.host = host;
    this.source = source; // 'mic' or 'pc' (the PC's own sound, through a loopback grant: main.js)
    this.micId = '';
    this.clean = true;
    this.boost = 1;     // (v89) the mic turned up (or down) before her ears: 1 = as it comes
    this.echo = true;   // (v89) Windows' echo cancellation (her own voice from the speakers taken out)
    this.onText = onText;
    this.onState = onState;
    this.onLevel = onLevel;
    this.onSpeechStart = onSpeechStart;
    this.onVoice = null;      // (v91) a voice began: her brain reads her prompt now, while you finish the sentence
    this.stream = null;
    this.ctx = null;
    this.gate = new Gate();
    this.preroll = [];
    this.chunks = [];
    this.state = 'off';
    this.holds = 0;          // she's talking (or something else needs quiet): nothing is heard
    this.deafUntil = 0;
    this.replyPauseUntil = 0;
    this.queue = Promise.resolve();
    this.lastLevel = 0;
    this.error = null;
    this.generation = 0;
    this.starting = null;
    this.onUnexpectedStop = null;
  }

  get on() {
    return Boolean(this.stream);
  }

  set(state) {
    if (this.state === state) return;
    this.state = state;
    this.onState?.(state);
  }

  // her settings: sensitivity, the pause that ends a sentence, Windows' clean-up of the mic
  tune({ sens, pause, clean, micId, gate, barge, boost, echo }) {
    if (Number.isFinite(Number(boost)) && Number(boost) > 0) {
      this.boost = Math.max(0.5, Math.min(4, Number(boost) / 100));
      if (this.amp) this.amp.gain.value = this.boost; // live, no reopening
    }
    this.gate.tune({ sens, hang: pause, gate });
    if (['any', 'clear', 'off'].includes(barge)) this.barge = barge;
    // Threshold and sensitivity are applied live; only capture constraints need reopening.
    const changedInput = typeof micId === 'string' && micId !== this.micId;
    const restart = (changedInput && this.error === 'nomic') ||
      ((this.on || Boolean(this.starting)) && (changedInput || (typeof echo === 'boolean' && echo !== this.echo) || (typeof clean === 'boolean' && clean !== this.clean)));
    if (gate !== undefined) this.gateSet = Number(gate) || 0;
    if (typeof clean === 'boolean') this.clean = clean;
    if (typeof echo === 'boolean') this.echo = echo;
    if (typeof micId === 'string') this.micId = micId;
    return restart;
  }

  // (v83) her voice started or stopped (listen.js): while it plays, the threshold is raised (her echo stays under it)
  talking(on, replyDelay = 0) {
    this.herTalking = Boolean(on);
    this.replyPauseUntil = on || !replyDelay ? 0 : performance.now() + replyDelay;
    if (replyDelay && !this.gate.talking) this.preroll = [];
    this.bargeRun = 0;
    this.barged = false;
    this.gate.raise = on && this.barge === 'clear' ? ECHO_RAISE : 1;
    if (on && this.barge === 'off') this.drop();
  }

  async open() {
    if (this.source === 'pc') {
      // the PC's sound: a screen share whose picture is dropped at once (main.js grants it with the loopback)
      const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: { width: 1, height: 1, frameRate: 1 } });
      stream.getVideoTracks().forEach((t) => { t.stop(); stream.removeTrack(t); });
      if (!stream.getAudioTracks().length) throw Object.assign(new Error('no PC sound'), { name: 'NotFoundError' });
      return stream;
    }
    return openMicrophone(this.micId, this.clean, this.echo);
  }

  async start() {
    if (this.stream) return true;
    if (this.starting) return this.starting;
    const generation = this.generation;
    const pending = this.startCapture(generation);
    this.starting = pending;
    try { return await pending; } finally { if (this.starting === pending) this.starting = null; }
  }

  async startCapture(generation) {
    this.error = null;
    try {
      const stream = await this.open();
      if (generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return false; }
      this.stream = stream;
      if (!stream.getAudioTracks().some(track => track.readyState !== 'ended')) throw Object.assign(new Error('no microphone audio track'), { name: 'NotFoundError' });
      // Some devices reject a forced 16 kHz context. frame() resamples the native rate.
      try { this.ctx = new AudioContext({ sampleRate: RATE }); }
      catch (err) {
        if (!['NotSupportedError', 'NotSupported'].includes(err.name)) throw err;
        this.ctx = new AudioContext();
      }
      const source = this.ctx.createMediaStreamSource(this.stream);
      // (v83) the low rumble (a fan, the desk, a car outside) cut first: it's no voice, it only set off her ears and
      // blurred what they heard
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = HIGHPASS_HZ;
      hp.Q.value = 0.707;
      this.proc = this.ctx.createScriptProcessor(FRAME, 1, 1);
      this.proc.onaudioprocess = (e) => this.frame(e.inputBuffer.getChannelData(0), e.inputBuffer.sampleRate);
      const mute = this.ctx.createGain(); // the processor only runs while it leads somewhere
      mute.gain.value = 0;
      // (v89) her mic's own volume (Settings › Hearing › Mic boost): a quiet mic turned up before anything listens
      this.amp = this.ctx.createGain();
      this.amp.gain.value = this.boost;
      // (v95) …and a limiter after it: a mic turned up 2–4× no longer clips (hoarse, broken words) when you speak up
      const limit = this.ctx.createDynamicsCompressor();
      limit.threshold.value = -8;
      limit.knee.value = 6;
      limit.ratio.value = 20;
      limit.attack.value = 0.002;
      limit.release.value = 0.12;
      source.connect(this.amp).connect(hp).connect(limit).connect(this.proc);
      this.proc.connect(mute).connect(this.ctx.destination);
      this.stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (this.stream !== stream) return;
        this.stop();
        this.onUnexpectedStop?.();
      });
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      if (generation !== this.generation || this.stream !== stream) return false;
      this.gate.reset();
      clearInterval(this.audioWatch);
      this.audioWatch = setInterval(() => {
        const ctx = this.ctx;
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      }, 5000);
      this.set('listening');
      if (this.source === 'mic') this.host.earsWarm?.(); // (v83) her ears loaded now, not after your first sentence
      return true;
    } catch (err) {
      if (generation !== this.generation) return false;
      this.error = err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'denied' : ['NotFoundError','OverconstrainedError'].includes(err?.name) ? 'nomic' : String(err?.message || err);
      this.stop();
      return false;
    }
  }

  async finish() {
    if (!this.on) return;
    if (this.proc) this.proc.onaudioprocess = null;
    const chunks = this.chunks;
    this.chunks = [];
    if (chunks.length) this.transcribe(chunks);
    try { await this.queue; } finally { this.stop(); }
  }

  stop() {
    clearInterval(this.audioWatch); this.audioWatch = null;
    this.generation++;
    this.starting = null;
    this.proc && (this.proc.onaudioprocess = null);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.stream = this.ctx = this.proc = this.amp = null;
    this.gate.reset();
    this.replyPauseUntil = 0;
    this.preroll = [];
    this.chunks = [];
    this.set('off');
  }

  // Nothing is heard while she talks (her voice would be heard as yours), or while another answer is coming.
  hold() {
    this.holds++;
    this.drop();
  }

  release() {
    this.holds = Math.max(0, this.holds - 1);
    if (!this.holds) this.deafUntil = performance.now() + TAIL_AFTER_HOLD_MS;
  }

  drop() {
    this.gate.reset();
    this.preroll = [];
    this.chunks = [];
    if (this.state === 'hearing') this.set('listening');
  }

  frame(input, rate) {
    this.captureRate = rate || RATE;
    const n = input.length;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / n);
    const now = performance.now();
    if (now - this.lastLevel > 120) {
      this.lastLevel = now;
      this.onLevel?.(Math.min(1, rms * METER));
    }
    if (this.holds || now < this.deafUntil || (this.herTalking && this.barge === 'off')) {
      if (this.gate.talking || this.preroll.length) this.drop();
      return;
    }
    if (now < this.replyPauseUntil && !this.gate.talking) return;
    const copy = new Float32Array(input);
    const seconds = n / rate;
    const was = this.gate.talking;
    const hang = this.fastEndpoint?.() ? Math.min(this.gate.hang, 0.45) : this.gate.hang;
    const event = this.gate.feed(rms, seconds, hang);
    if (!was && !event) {
      this.preroll.push(copy);
      if (this.preroll.length > Math.ceil(PRE_SECONDS / seconds)) this.preroll.shift();
      return;
    }
    if (event === 'start') {
      this.chunks = [...this.preroll, copy];
      this.preroll = [];
      this.set('hearing');
      if (this.source === 'mic') this.onVoice?.();
      this.bargeRun = 0;
      this.barged = false;
      // (v83) only her voice is cut by the start of yours, and only when that's how you set it ('any'); her thinking
      // isn't cut by a sound at all — the words you said do that, once they're heard (listen.js)
      if (this.source === 'mic' && this.herTalking && this.barge === 'any') { this.barged = true; this.onSpeechStart?.(); }
      return;
    }
    this.chunks.push(copy);
    // (v83) 'clear': a voice well over the threshold for a little over half a second cuts her off
    if (this.source === 'mic' && this.herTalking && this.barge === 'clear' && !this.barged) {
      this.bargeRun = rms > this.gate.threshold * BARGE_OVER ? this.bargeRun + seconds : Math.max(0, this.bargeRun - seconds / 2);
      if (this.bargeRun >= BARGE_S) { this.barged = true; this.onSpeechStart?.(); }
    }
    if (event === 'end') {
      const long = this.gate.long;
      const chunks = this.chunks;
      this.chunks = [];
      this.gate.reset();
      if (!long) return this.set('listening');
      this.transcribe(chunks);
    }
  }

  transcribe(chunks) {
    // the PC's sound, light: one phrase now and then, never a queue of them, at most its last 12 s (her ears
    // decoding everything a video says kept the processor busy)
    if (this.source === 'pc') {
      const now = performance.now();
      if (this.busy || now - (this.lastPc || -Infinity) < PC_EVERY_MS) return this.set('listening');
      this.lastPc = now;
      let keep = 0;
      let from = chunks.length;
      while (from > 0 && keep < RATE * PC_MAX_S) keep += chunks[--from].length;
      chunks = chunks.slice(from);
    }
    this.busy = true;
    this.set('thinking');
    const total = chunks.reduce((a, c) => a + c.length, 0);
    const pcm = new Int16Array(total);
    // (v95) a quiet phrase is brought up to a clear level before her ears read it (up to ×6): a soft voice or a mic
    // far away is understood as well as a loud one
    let peak = 0;
    for (const c of chunks) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > peak) peak = v; }
    const lift = phraseGain(peak);
    let at = 0;
    for (const c of chunks) {
      for (let i = 0; i < c.length; i++) pcm[at++] = Math.max(-32768, Math.min(32767, Math.round(c[i] * lift * 32767)));
    }
    // The recognizer requires 16 kHz even when the actual audio device runs at 44.1/48 kHz.
    const audio = resamplePcm(pcm, this.captureRate || RATE, RATE);
    const generation = this.generation;
    // one at a time, in order: a long sentence being decoded makes the next wait its turn
    this.queue = this.queue.then(async () => {
      try {
        const res = await this.host.earsHear(audio);
        if (!this.on || generation !== this.generation) return;
        if (!res.ok) { this.error = res.error; this.onError?.(this.error); }
        else if (!this.holds && worthHearing(res.text)) this.onText(res.text.trim());
      } catch (err) {
        this.error = String(err?.message || err);
        this.onError?.(this.error);
      } finally {
        this.busy = false;
        if (this.on) this.set(this.gate.talking ? 'hearing' : 'listening');
      }
    });
  }
}
