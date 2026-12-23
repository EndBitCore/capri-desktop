import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Capri } = await import('../src/renderer/js/capri.js');

const frame = (overrides = {}) => Object.assign(Object.create(Capri.prototype), {
  frameMs: 1000 / 30, mode: 'idle', stance: 'stand', busy: false, dragging: false,
  air: null, skid: false, act: null, gameActive: false, hidden: false,
  stowed: false, dormant: false, riding: null, lastDraw: 0,
  drawFrame() {}, behave() {}, flyOffLedge() {},
}, overrides);

test('ordinary animations draw at the selected FPS on both 60 and 144 Hz displays', () => {
  const request = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  try {
    for (const hz of [60, 144]) {
      for (const rate of [6, 20, 30, 60]) {
        let draws = 0;
        const pet = frame({ frameMs: 1000 / rate, drawFrame() { draws++; } });
        for (let i = 0; i < hz; i++) pet.loop(1000 + i * 1000 / hz);
        assert.equal(draws, rate);
      }
    }
  } finally { globalThis.requestAnimationFrame = request; }
});

test('window rendering switches interactive drawing between 60 FPS and the selected FPS', () => {
  const request = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  try {
    for (const state of [{ dragging: true }, { stance: 'fly' }, { stance: 'sit', perch: { id: 'editor' } }]) {
      for (const smooth of [true, false]) {
        let draws = 0;
        const pet = frame({
          ...state, smoothWindowMotion: smooth, frameMs: 1000 / 6,
          drawFrame() { draws++; }, place() {},
        });
        for (let i = 0; i < 144; i++) pet.loop(1000 + i * 1000 / 144);
        assert.equal(draws, smooth ? 60 : 6);
      }
    }
  } finally { globalThis.requestAnimationFrame = request; }
});

test('hidden, stowed, and dormant states use a 250 ms wake timer without drawing or behaving', () => {
  const nativeTimeout = globalThis.setTimeout;
  const nativeRaf = globalThis.requestAnimationFrame;
  const timers = [];
  let rafs = 0, draws = 0, behaviors = 0;
  globalThis.setTimeout = (fn, delay) => (timers.push({ fn, delay }), timers.length);
  globalThis.requestAnimationFrame = () => { rafs++; };
  try {
    for (const state of [{ hidden: true }, { stowed: true }, { dormant: true }]) {
      const capri = frame({ ...state, drawFrame: () => draws++, behave: () => behaviors++ });
      capri.loop(1000);
    }
  } finally {
    globalThis.setTimeout = nativeTimeout;
    globalThis.requestAnimationFrame = nativeRaf;
  }
  assert.deepEqual(timers.map(({ delay }) => delay), [250, 250, 250]);
  assert.equal(rafs, 0);
  assert.equal(draws, 0);
  assert.equal(behaviors, 0);
});

test('a hidden loop resumes rendering on its timer after Capri becomes visible', () => {
  const nativeTimeout = globalThis.setTimeout;
  const nativeRaf = globalThis.requestAnimationFrame;
  let wake, rafs = 0, draws = 0, behaviors = 0;
  globalThis.setTimeout = (fn, delay) => { assert.equal(delay, 250); wake = fn; return 1; };
  globalThis.requestAnimationFrame = () => { rafs++; };
  const capri = frame({ hidden: true, drawFrame: () => draws++, behave: () => behaviors++ });
  try {
    capri.loop(1000);
    capri.hidden = false;
    wake();
  } finally {
    globalThis.setTimeout = nativeTimeout;
    globalThis.requestAnimationFrame = nativeRaf;
  }
  assert.equal(rafs, 1);
  assert.equal(draws, 1);
  assert.equal(behaviors, 1);
});
