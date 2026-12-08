import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
globalThis.Image = class { set src(value) { this._src = value; } };
const { Chip } = await import('../src/renderer/js/chip.js');
const { FxLayer } = await import('../src/renderer/js/fx.js');
const { Pc } = await import('../src/renderer/js/pc.js');

test('game suppresses unsolicited CPU polls and observation resumes afterwards', async () => {
  let polls = 0;
  const pc = Object.assign(Object.create(Pc.prototype), {
    enabled: true, capri: { gameActive: true }, hotSince: 100,
    host: { cpu: async () => { polls++; return 0; } },
  });
  await pc.checkCpu();
  assert.equal(polls, 0);
  assert.equal(pc.hotSince, 0);
  pc.capri.gameActive = false;
  await pc.checkCpu();
  assert.equal(polls, 1);
});

test('stowed chip uses a 12 fps timer during games and retains RAF for drag/morph', () => {
  const nativeTimeout = globalThis.setTimeout;
  const nativeRaf = globalThis.requestAnimationFrame;
  const timers = [];
  let rafs = 0, draws = 0;
  globalThis.setTimeout = (fn, delay) => (timers.push(delay), timers.length);
  globalThis.requestAnimationFrame = () => { rafs++; };
  const makeChip = (overrides = {}) => Object.assign(Object.create(Chip.prototype), {
    visible: true, gameActive: true, dragging: false, morphing: () => false, last: 0,
    w: 1, h: 1, ctx: { setTransform() {}, clearRect() {} }, draw: () => draws++,
  }, overrides);
  try {
    makeChip().loop(1000);
    assert.equal(timers[0], 1000 / 12);
    assert.equal(rafs, 0);
    assert.equal(draws, 1);
    makeChip({ dragging: true }).loop(1000);
    assert.equal(rafs, 1);
    makeChip({ morphing: () => true }).loop(1000);
    assert.equal(rafs, 2);
  } finally {
    globalThis.setTimeout = nativeTimeout;
    globalThis.requestAnimationFrame = nativeRaf;
  }
});

test('game caps non-smooth FX at 15 fps while smooth FX keep their display-rate cadence', () => {
  const nativeRaf = globalThis.requestAnimationFrame;
  let rafs = 0, plainDraws = 0, smoothDraws = 0;
  globalThis.requestAnimationFrame = () => { rafs++; };
  const layer = (smooth, draw) => Object.assign(Object.create(FxLayer.prototype), {
    gameActive: true, frameMs: 1000 / 30, maxFps: 0, last: 1000,
    canvas: { width: 1, height: 1 }, ctx: { clearRect() {}, save() {}, restore() {} },
    size: { w: 1, h: 1 }, excludeRects: [], items: [{ smooth, born: 0, life: 5000 }], draw,
  });
  try {
    layer(false, () => plainDraws++).frame(1050);
    layer(true, () => smoothDraws++).frame(1050);
  } finally {
    globalThis.requestAnimationFrame = nativeRaf;
  }
  assert.equal(plainDraws, 0);
  assert.equal(smoothDraws, 1);
  assert.equal(rafs, 2);
});
