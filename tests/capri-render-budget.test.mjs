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

test('sleep caps configured 30 and 60 fps at six fps', () => {
  for (const frameMs of [1000 / 30, 1000 / 60]) {
    assert.equal(frame({ frameMs, mode: 'sleep' }).interval(), 1000 / 6);
  }
});

test('game caps idle animation at 15 fps but leaves busy animation at its selected rate', () => {
  assert.equal(frame({ gameActive: true }).interval(), 1000 / 15);
  assert.equal(frame({ gameActive: true, busy: true }).interval(), 1000 / 30);
  assert.equal(frame({ gameActive: true, dragging: true }).interval(), 1000 / 30);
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
