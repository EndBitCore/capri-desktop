import test from 'node:test';
import assert from 'node:assert/strict';
const motion = { matches: false };
globalThis.matchMedia = () => motion;
const { Capri } = await import('../src/renderer/js/capri.js');

function avatar() {
  const win = { id: 'editor', x: 200, y: 120, w: 600, h: 400 };
  return Object.assign(Object.create(Capri.prototype), {
    view: { w: 1200, h: 900 }, windows: { fg: win.id, wins: [win] },
    possessWindows: true, stance: 'stand', busy: false, pos: { x: 100, y: 850 }, scale: 1,
  });
}

test('angry avatar can enter a window from standing without a perch', () => {
  const c = avatar();
  assert.equal(c.canPossess(), false);
  assert.equal(c.canPossess(true), true);
  c.dragging = true;
  assert.equal(c.canPossess(true), false);
});

test('angry reaction waits during interactions and has a cooldown', () => {
  const c = avatar(), calls = [];
  c.isAngry = () => true;
  c.possess = options => calls.push(options);
  c.speaking = true;
  assert.equal(c.reactAngry(1000), false);
  c.speaking = false;
  assert.equal(c.reactAngry(1000), true);
  assert.equal(c.reactAngry(2000), false);
  assert.deepEqual(calls, [{ angry: true }]);
});

test('anger respects disabled possession, reduced motion and fullscreen windows', () => {
  const c = avatar();
  c.possessWindows = false;
  assert.equal(c.canPossess(true), false);
  c.possessWindows = true;
  motion.matches = true;
  try { assert.equal(c.canPossess(true), false); } finally { motion.matches = false; }
  c.windows.wins[0].fullscreen = true;
  assert.equal(c.canPossess(true), false);
});

test('standing possession reaches the angry effect and releases the avatar', async () => {
  const c = avatar();
  let effect, departed = false;
  Object.assign(c, {
    wake() {}, perform: async () => {}, enterPossessedWindow: async () => {},
    fx: { possess: (_rect, options) => { effect = options; return { leave() { departed = true; } }; }, streak() {} },
    voice: { play() {} }, pickSeat: () => null, canSit: () => false,
    spot: () => ({ x: 1000, y: 850 }), head: p => ({ x: p.x, y: p.y, top: p.y }),
    arrive: async () => {}, settle: async () => { c.busy = false; },
  });
  assert.equal(await c.possess({ angry: true }), true);
  assert.equal(effect.angry, true);
  assert.equal(departed, true);
  assert.equal(c.busy, false);
});
