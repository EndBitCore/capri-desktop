import test from 'node:test';
import assert from 'node:assert/strict';
import { InterfaceAudio, PALETTE, interfaceAudio, typingFeedback } from '../src/renderer/js/sound-palette.mjs';
import { CUES, Voice } from '../src/renderer/js/voice.js';

function fixture() {
  let time = 0;
  const sources = [];
  const param = () => ({ value: 0, calls: [], setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.calls.push(v); }, exponentialRampToValueAtTime(v) { this.calls.push(v); }, setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), connect(next) { return next; }, disconnect() {} });
  const ctx = {
    state: 'running', currentTime: 0, destination: node(),
    createGain: node, createBiquadFilter: node,
    createDynamicsCompressor() { return { ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }; },
    createOscillator() { const n = { ...node(), start() {}, stop() { this.stopped = true; } }; sources.push(n); return n; },
    createBufferSource() { return this.createOscillator(); },
  };
  return { audio: new InterfaceAudio({ contextFactory: () => ctx, clock: () => time }), sources, advance(ms) { time += ms; }, finish() { for (const n of sources.splice(0)) n.onended(); } };
}

test('every companion cue is supported; disabled and unknown sounds do not open a device', () => {
  for (const cue of CUES) assert.ok(PALETTE[cue], cue);
  let opened = 0;
  const audio = new InterfaceAudio({ contextFactory: () => { opened++; throw Error('no device'); } });
  assert.equal(audio.play('unknown'), false);
  audio.configure({ muted: true });
  assert.equal(audio.play('hello'), false);
  audio.configure({ muted: false, volume: 0 });
  assert.equal(audio.play('hello'), false);
  assert.equal(opened, 0);
  audio.configure({ volume: 1 });
  assert.equal(audio.play('hello'), false);
  assert.equal(opened, 1);
});

test('fast text and duplicate click handlers cannot create a wall of sound', () => {
  const f = fixture();
  assert.equal(f.audio.play('blip'), true);
  for (let i = 0; i < 100; i++) assert.equal(f.audio.play('blip'), false);
  assert.equal(f.audio.play('hover'), false);
  assert.equal(f.audio.play('click'), true);
  assert.equal(f.audio.play('select'), false);
  f.finish();
  f.advance(139);
  assert.equal(f.audio.play('blip'), false);
  f.advance(1);
  assert.equal(f.audio.play('blip'), true);
});

test('overlapping effects are bounded and finished nodes release their slots', () => {
  const f = fixture();
  for (let i = 0; i < 6; i++) { assert.equal(f.audio.play('done'), true); f.advance(110); }
  assert.equal(f.audio.play('alert'), false);
  assert.equal(f.audio.active.size, 6);
  f.finish();
  assert.equal(f.audio.active.size, 0);
  assert.equal(f.audio.play('alert'), true);
});

test('mute fades and stops existing sounds, including custom samples', () => {
  const f = fixture();
  assert.equal(f.audio.playBuffer('purr', { duration: 2 }), true);
  f.audio.configure({ muted: true });
  assert.ok(f.sources.every(source => source.stopped));
  assert.equal([...f.audio.active][0].level.gain.value, 0);
  assert.equal(f.audio.playBuffer('done', { duration: 1 }), false);
  f.finish();
  f.audio.configure({ muted: false, volume: 2 });
  f.advance(110);
  assert.equal(f.audio.volume, 1);
  assert.equal(f.audio.play('click'), true);
});

test('dialogue lowers actions while retaining quiet text; audible speech suppresses text', () => {
  const f = fixture();
  f.audio.play('done');
  f.audio.setDialogue(true);
  assert.equal([...f.audio.active][0].level.gain.value, .45);
  assert.equal(f.audio.play('blip'), true);
  f.audio.setSpeaking(true);
  assert.equal([...f.audio.active].find(item => item.cue === 'blip').level.gain.value, 0);
  f.advance(300);
  assert.equal(f.audio.play('tick'), false);
  assert.equal(f.audio.play('error'), true);
  assert.equal([...f.audio.active].find(item => item.cue === 'error').level.gain.value, .25);
  f.audio.setSpeaking(false);
  f.audio.setDialogue(false);
  assert.equal([...f.audio.active][0].level.gain.value, 1);
});

test('a closed remote speaker cannot leave utility windows permanently ducked', () => {
  const f = fixture();
  f.audio.remoteSpeech.set('other-window', 5000);
  assert.equal(f.audio.play('blip'), false);
  f.advance(5001);
  assert.equal(f.audio.play('blip'), true);
});

test('custom companion overrides still use the shared bus', () => {
  const voice = new Voice(), buffer = { duration: .2 };
  voice.custom.set('done', buffer);
  const old = interfaceAudio.playBuffer;
  let received;
  interfaceAudio.playBuffer = (...args) => { received = args; return true; };
  try {
    assert.equal(voice.play('done'), true);
    assert.deepEqual(received, ['done', buffer, {}]);
    voice.muted = true;
    assert.equal(voice.play('done'), false);
  } finally { interfaceAudio.playBuffer = old; }
});

test('typing feedback ignores passwords, composition, paste and disabled surfaces', () => {
  const old = interfaceAudio.play;
  let listener, enabled = true, count = 0;
  interfaceAudio.play = () => { count++; };
  const root = { addEventListener(name, fn) { listener = fn; }, removeEventListener(name, fn) { assert.equal(fn, listener); } };
  const editable = { matches: selector => selector.startsWith('input,') };
  const fire = overrides => listener({ target: editable, inputType: 'insertText', ...overrides });
  try {
    const dispose = typingFeedback(root, () => enabled);
    fire({});
    fire({ isComposing: true });
    fire({ inputType: 'insertFromPaste' });
    fire({ defaultPrevented: true });
    fire({ target: { matches: () => true } });
    enabled = false;
    fire({});
    assert.equal(count, 1);
    dispose();
  } finally { interfaceAudio.play = old; }
});
