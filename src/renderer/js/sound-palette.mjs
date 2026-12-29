// Capri's quiet electronic vocabulary. All UI surfaces share one bounded audio bus.
const pulse = (f0, f1 = f0, dur = .12, vol = .05, at = 0) => ({ f0, f1, dur, vol, at });
const OUTPUT_GAIN = 3.2;
export const PALETTE = Object.freeze({
  hover: [pulse(410, 430, .065, .016)],
  click: [pulse(380, 300, .09, .045)],
  select: [pulse(420, 470, .12, .043)],
  tab: [pulse(290, 420, .16, .045)],
  'toggle-on': [pulse(330, 490, .15, .045)],
  'toggle-off': [pulse(440, 300, .15, .042)],
  tick: [pulse(330, 290, .065, .021)],
  'timer-step': [pulse(680, 420, .035, .012)],
  blip: [pulse(275, 190, .05, .017)],
  open: [pulse(270, 420, .24, .055), pulse(540, 560, .19, .018, .055)],
  close: [pulse(400, 250, .23, .052)],
  'teleport-in': [pulse(240, 430, .22, .052), pulse(480, 530, .16, .018, .04)],
  'teleport-out': [pulse(410, 210, .22, .05)],
  done: [pulse(350, 420, .26, .057), pulse(525, 550, .23, .024, .065)],
  alert: [pulse(460, 420, .24, .06), pulse(300, 320, .2, .023, .06)],
  error: [pulse(280, 210, .27, .063), pulse(350, 290, .21, .018, .035)],
  hello: [pulse(310, 460, .3, .055), pulse(620, 640, .22, .019, .06)],
  star: [pulse(660, 720, .4, .034), pulse(440, 460, .32, .022, .04)],
  land: [pulse(155, 95, .15, .066)],
  rise: [pulse(190, 390, .2, .046)],
  bolt: [pulse(240, 310, .13, .046), pulse(480, 360, .09, .012, .025)],
  charge: [pulse(220, 420, .25, .048)],
  possess: [pulse(360, 260, .29, .046), pulse(540, 400, .23, .02, .04)],
  throw: [pulse(340, 140, .25, .05)],
  crash: [pulse(175, 75, .23, .075), pulse(260, 160, .13, .02)],
  remind: [pulse(420, 460, .36, .053), pulse(630, 660, .28, .023, .07)],
  purr: [pulse(58, 58, 1.15, .065)],
});

const quiet = new Set(['hover', 'tick', 'blip', 'timer-step']);
const movement = new Set(['land', 'rise', 'bolt', 'charge', 'possess', 'throw', 'crash', 'teleport-in', 'teleport-out']);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export class InterfaceAudio {
  constructor({ contextFactory, clock = () => performance.now() } = {}) {
    this.contextFactory = contextFactory || (() => new globalThis.AudioContext());
    this.clock = clock;
    this.ctx = null;
    this.muted = false;
    this.volume = .7;
    this.speaking = false;
    this.dialogue = false;
    this.remoteSpeech = new Map();
    this.remoteDialogue = new Map();
    this.last = new Map();
    this.active = new Set();
  }

  ensure() {
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const ctx = this.contextFactory();
        this.ctx = ctx;
        this.input = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
        filter.Q.value = .55;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -22;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = .008;
        comp.release.value = .18;
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume * OUTPUT_GAIN;
        this.input.connect(filter).connect(comp).connect(this.master).connect(ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch { return null; }
  }

  configure({ muted, volume } = {}) {
    if (typeof muted === 'boolean') this.muted = muted;
    if (Number.isFinite(volume)) this.volume = clamp(volume, 0, 1);
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * OUTPUT_GAIN, now, .012);
    }
    if (this.muted || this.volume === 0) this.stop();
  }

  isSpeaking() {
    const now = this.clock();
    for (const [id, until] of this.remoteSpeech) if (until <= now) this.remoteSpeech.delete(id);
    return this.speaking || this.remoteSpeech.size > 0;
  }

  setSpeaking(on) { this.speaking = Boolean(on); this.duck(); }
  setDialogue(on) { this.dialogue = Boolean(on); this.duck(); }

  levelFor(cue) {
    const now = this.clock();
    for (const [id, until] of this.remoteDialogue) if (until <= now) this.remoteDialogue.delete(id);
    if (this.isSpeaking()) return quiet.has(cue) ? 0 : .25;
    return (this.dialogue || this.remoteDialogue.size > 0) && !quiet.has(cue) ? .45 : 1;
  }

  duck() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const item of this.active) {
      item.level.gain.setTargetAtTime(this.levelFor(item.cue), now, .025);
    }
  }

  stop() {
    for (const item of this.active) {
      item.level.gain.setTargetAtTime(0, this.ctx.currentTime, .006);
      for (const source of item.sources) { try { source.stop(this.ctx.currentTime + .04); } catch { /* ended */ } }
    }
  }

  reserve(cue, opts = {}) {
    if (this.muted || this.volume <= 0 || !PALETTE[cue] || (quiet.has(cue) && this.isSpeaking())) return null;
    const now = this.clock();
    const timerStep = cue === 'timer-step';
    const group = timerStep ? cue : quiet.has(cue) ? 'detail' : movement.has(cue) ? 'movement' : 'action';
    const wait = timerStep ? 35 : cue === 'purr' ? 1200 : cue === 'blip' ? 140 : cue === 'hover' ? 180 : quiet.has(cue) ? 95 : movement.has(cue) ? 125 : 100;
    if (now - (this.last.get(cue) ?? -Infinity) < wait || (!timerStep && now - (this.last.get(group) ?? -Infinity) < 65) || this.active.size >= 6) return null;
    const ctx = this.ensure();
    if (!ctx) return null;
    this.last.set(cue, now);
    this.last.set(group, now);
    const level = ctx.createGain();
    level.gain.value = this.levelFor(cue);
    level.connect(this.input);
    const item = { cue, level, sources: [], pending: 0 };
    this.active.add(item);
    item.strength = (opts.soft ? .6 : 1) * (Number.isFinite(opts.power) ? .65 + clamp(opts.power, 0, 1) * .35 : 1);
    return item;
  }

  track(item, source, nodes = []) {
    item.sources.push(source);
    item.pending++;
    source.onended = () => {
      source.disconnect();
      for (const node of nodes) node.disconnect();
      if (--item.pending === 0) { item.level.disconnect(); this.active.delete(item); }
    };
  }

  renderTone(item, { f0, f1 = f0, dur = .12, vol = .04, at = 0 }) {
    const ctx = this.ctx, start = ctx.currentTime + at;
    const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(clamp(f0, 65, 900), start);
    oscillator.frequency.exponentialRampToValueAtTime(clamp(f1, 65, 900), start + dur);
    const attack = item.cue === 'timer-step' ? .002 : Math.min(.025, dur * .28);
    const end = start + dur;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(clamp(vol, 0, .08) * item.strength, start + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, end - .01);
    envelope.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(envelope).connect(item.level);
    this.track(item, oscillator, [envelope]);
    oscillator.start(start);
    oscillator.stop(end + .005);
  }

  play(cue, opts = {}) {
    const item = this.reserve(cue, opts);
    if (!item) return false;
    if (cue === 'purr') this.renderPurr(item);
    else for (const tone of PALETTE[cue]) this.renderTone(item, tone);
    return true;
  }

  renderPurr(item) {
    // Restore her warm, trembling purr: a low buzz with 23 Hz amplitude modulation.
    const ctx = this.ctx, start = ctx.currentTime;
    const oscillator = ctx.createOscillator(), lfo = ctx.createOscillator();
    const filter = ctx.createBiquadFilter(), tremolo = ctx.createGain();
    const depth = ctx.createGain(), envelope = ctx.createGain();
    oscillator.type = 'sawtooth';
    oscillator.frequency.value = 58;
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = .55;
    tremolo.gain.value = .5;
    lfo.frequency.value = 23;
    depth.gain.value = .5;
    lfo.connect(depth).connect(tremolo.gain);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(PALETTE.purr[0].vol * item.strength, start + .12);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + 1.07);
    envelope.gain.linearRampToValueAtTime(0, start + 1.15);
    oscillator.connect(filter).connect(tremolo).connect(envelope).connect(item.level);
    this.track(item, oscillator, [filter, tremolo, envelope]);
    this.track(item, lfo, [depth]);
    oscillator.start(start);
    lfo.start(start);
    oscillator.stop(start + 1.16);
    lfo.stop(start + 1.16);
  }

  tone(options = {}) {
    const item = this.reserve('click');
    if (!item) return false;
    this.renderTone(item, { f0: 360, ...options, dur: clamp(options.dur ?? .12, .05, .65), at: clamp(options.at ?? 0, 0, .2) });
    return true;
  }

  playBuffer(cue, buffer, opts = {}) {
    const item = this.reserve(cue, opts);
    if (!item) return false;
    const ctx = this.ctx, source = ctx.createBufferSource(), envelope = ctx.createGain();
    const now = ctx.currentTime, duration = buffer.duration;
    source.buffer = buffer;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(.35 * item.strength, now + Math.min(.025, duration / 3));
    envelope.gain.setValueAtTime(.35 * item.strength, now + Math.max(duration / 3, duration - .04));
    envelope.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(envelope).connect(item.level);
    this.track(item, source, [envelope]);
    source.start(now);
    return true;
  }
}

export const interfaceAudio = new InterfaceAudio();

export function typingFeedback(root, enabled = () => true) {
  const listener = event => {
    const field = event.composedPath?.()[0] || event.target;
    if (!enabled() || event.isComposing || event.defaultPrevented || field?.matches?.('input[type=password], [readonly], :disabled')) return;
    if (!field?.matches?.('input, textarea, [contenteditable="true"]')) return;
    if (['insertText', 'deleteContentBackward', 'deleteContentForward'].includes(event.inputType)) interfaceAudio.play('tick');
  };
  root.addEventListener('beforeinput', listener);
  return () => root.removeEventListener('beforeinput', listener);
}

// Speech from the companion also lowers effects in separate utility windows.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof BroadcastChannel !== 'undefined') {
  const channel = new BroadcastChannel('capri-interface-audio');
  const id = Math.random().toString(36).slice(2);
  let heartbeat;
  const announce = () => channel.postMessage({ id, speaking: interfaceAudio.speaking, dialogue: interfaceAudio.dialogue });
  const syncSpeech = () => {
    clearInterval(heartbeat);
    announce();
    if (interfaceAudio.speaking || interfaceAudio.dialogue) heartbeat = setInterval(announce, 2000);
  };
  for (const method of ['setSpeaking', 'setDialogue']) {
    const update = interfaceAudio[method].bind(interfaceAudio);
    const property = method === 'setSpeaking' ? 'speaking' : 'dialogue';
    interfaceAudio[method] = on => {
      if (interfaceAudio[property] === Boolean(on)) return;
      update(on);
      syncSpeech();
    };
  }
  const configure = interfaceAudio.configure.bind(interfaceAudio);
  const savedKey = 'capri-interface-audio-settings';
  try { configure(JSON.parse(localStorage.getItem(savedKey) || '{}')); } catch { /* optional storage */ }
  interfaceAudio.configure = settings => {
    configure(settings);
    const state = { muted: interfaceAudio.muted, volume: interfaceAudio.volume };
    try { localStorage.setItem(savedKey, JSON.stringify(state)); } catch { /* optional storage */ }
    channel.postMessage({ settings: state });
  };
  window.addEventListener('storage', event => {
    if (event.key === savedKey) { try { configure(JSON.parse(event.newValue || '{}')); } catch { /* invalid state */ } }
  });
  channel.onmessage = ({ data }) => {
    if (data?.settings) { configure(data.settings); return; }
    if (typeof data?.id !== 'string' || typeof data.speaking !== 'boolean') return;
    if (data.speaking) interfaceAudio.remoteSpeech.set(data.id, interfaceAudio.clock() + 5000);
    else interfaceAudio.remoteSpeech.delete(data.id);
    if (data.dialogue) interfaceAudio.remoteDialogue.set(data.id, interfaceAudio.clock() + 5000);
    else interfaceAudio.remoteDialogue.delete(data.id);
    interfaceAudio.duck();
  };
  window.addEventListener('pagehide', () => { clearInterval(heartbeat); channel.postMessage({ id, speaking: false, dialogue: false }); channel.close(); }, { once: true });
}
