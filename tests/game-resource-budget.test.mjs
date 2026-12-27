import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
globalThis.Image = class { set src(value) { this._src = value; } };
const { Chip } = await import('../src/renderer/js/chip.js');
const { FxLayer } = await import('../src/renderer/js/fx.js');
const { loadWindowCels } = await import('../src/renderer/js/window-cels.mjs');
const { Pc } = await import('../src/renderer/js/pc.js');

test('switching screens cancels queued effects while accepting effects for the new screen', async () => {
  const layer = new FxLayer({ width: 200, height: 100, getContext: () => ({ clearRect() {} }) });
  const drawn = [];
  layer.scheduleEffect(0, () => drawn.push('previous screen'));
  layer.clear();
  assert.equal(layer.pendingEffects.size, 0);
  layer.scheduleEffect(0, () => drawn.push('current screen'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(drawn, ['current screen']);
  assert.equal(layer.pendingEffects.size, 0);
});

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

test('stowed chip uses a 24 fps timer during games and retains RAF for drag/morph', () => {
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
    assert.equal(timers[0], 1000 / 24);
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

test('a moving bolt clears only the previous trail and respects the game budget', t => {
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => { globalThis.requestAnimationFrame = raf; });
  const clears = [];
  const ctx = { clearRect(...r){ clears.push(r); }, save(){}, restore(){}, beginPath(){},
    moveTo(){}, lineTo(){}, closePath(){}, fill(){}, stroke(){}, setTransform(){} };
  const fx = new FxLayer({style:{},getContext:()=>ctx});
  fx.resize(3840,2160);
  fx.frameMs = 1000/30;
  const bolt = fx.add({ type:'miniBolt', smooth:true, life:Infinity, trail:[], follow:()=>({x:900,y:500}) });
  fx.frame(bolt.born+10);
  fx.frame(bolt.born+27);
  assert.equal(clears.length,2);
  assert.ok(clears[1][2]<500 && clears[1][3]<500);
  assert.equal(bolt.warned,undefined);
  fx.gameActive = true;
  fx.frame(bolt.born+45);
  fx.frame(bolt.born+62);
  assert.equal(clears.length,3);
});

test('window interference keeps the moving mini bolt at the selected frame rate', t => {
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => { globalThis.requestAnimationFrame = raf; });
  const draws = [];
  const fx = Object.assign(Object.create(FxLayer.prototype), {
    frameMs: 1000 / 60, last: 1000, nextFrame: 1000 + 1000 / 60,
    canvas: { width: 3840, height: 2160 },
    ctx: { clearRect() {}, save() {}, restore() {} },
    items: [{ type: 'miniBolt', smooth: true, born: 0, life: Infinity },
      { type: 'miniInterference', born: 1000, life: 300,
        rect: () => ({ x: 100, y: 100, w: 800, h: 600 }) }],
    draw: item => draws.push(item.type),
  });
  fx.frame(1017);
  fx.frame(1034);
  assert.deepEqual(draws, ['miniBolt', 'miniInterference', 'miniBolt', 'miniInterference']);
  assert.deepEqual(fx.boltBounds, { left: 100, top: 100, right: 900, bottom: 700 });
});

test('ordinary effects use the configured drawing rate during games', () => {
  const nativeRaf = globalThis.requestAnimationFrame;
  let rafs = 0, plainDraws = 0, smoothDraws = 0;
  globalThis.requestAnimationFrame = () => { rafs++; };
  const layer = (smooth, draw) => Object.assign(Object.create(FxLayer.prototype), {
    gameActive: true, frameMs: 1000 / 30, frameStep: 1000 / 30, last: 1000, nextFrame: 1000 + 1000 / 30,
    canvas: { width: 1, height: 1 }, ctx: { clearRect() {}, save() {}, restore() {} },
    size: { w: 1, h: 1 }, excludeRects: [], items: [{ smooth, born: 0, life: 5000 }], draw,
  });
  try {
    layer(false, () => plainDraws++).frame(1030);
    layer(true, () => smoothDraws++).frame(1050);
  } finally {
    globalThis.requestAnimationFrame = nativeRaf;
  }
  assert.equal(plainDraws, 0);
  assert.equal(smoothDraws, 1);
  assert.equal(rafs, 2);
});

test('idle desktop backing store shrinks and the next effect restores its full resolution', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const nativeRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => { globalThis.requestAnimationFrame = nativeRaf; });
  const canvas = {
    id: 'fx', style: {},
    getContext: () => ({ setTransform() {}, clearRect() {}, save() {}, restore() {} }),
  };
  const fx = new FxLayer(canvas);
  fx.resize(3840, 2160);
  assert.deepEqual([canvas.width, canvas.height], [1, 1]);
  fx.stretchArt = {};
  fx.stretchReady = Promise.resolve(true);
  fx.lying().stop();
  fx.frame(performance.now() + 100);
  t.mock.timers.tick(8000);
  assert.deepEqual([canvas.width, canvas.height], [1, 1]);
  assert.equal(canvas.style.width, '3840px');
  fx.resize(1920,1080);
  assert.deepEqual([canvas.width, canvas.height], [1, 1]);
  fx.resize(3840,2160);
  fx.add({ type: 'spark', life: 200 });
  assert.deepEqual([canvas.width, canvas.height], [3840, 2160]);
  t.mock.timers.tick(52000);
  assert.equal(fx.stretchArt, null);
  assert.equal(fx.stretchReady, null);
});

test('window effects load only the requested frames and expire after the last use', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const frames = loadWindowCels(['hit']);
  assert.deepEqual(Object.keys(frames), ['hit']);
  t.mock.timers.tick(20000);
  loadWindowCels(['window_glitch','entry','exit']);
  t.mock.timers.tick(10000);
  assert.equal(frames.hit.length, 5);
  assert.equal(frames.window_glitch.length, 6);
  assert.deepEqual(Object.keys(frames), ['hit','window_glitch']);
  t.mock.timers.tick(20000);
  assert.deepEqual(Object.keys(frames), []);
});
