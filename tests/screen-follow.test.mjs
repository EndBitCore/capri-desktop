import test from 'node:test';
import assert from 'node:assert/strict';
import { createScreenFollower } from '../src/renderer/js/screen-follow.js';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Capri } = await import('../src/renderer/js/capri.js');

function fixture(move) {
  const state = { current: 1, list: [{ id: 1 }, { id: 2 }, { id: 3 }] };
  let enabled = true, free = true;
  const moved = [], errors = [];
  const follow = createScreenFollower({ screens: () => state, enabled: () => enabled,
    canMove: () => free, move: move || (async id => { moved.push(id); state.current = id; }),
    onError: e => errors.push(e) });
  return { follow, state, moved, errors, setFree: x => free = x, setEnabled: x => enabled = x };
}

test('same display must be observed twice; returning home or crossing another display resets the count', async () => {
  const f = fixture();
  await f.follow({ display: 2 }); await f.follow({ display: 3 });
  assert.deepEqual(f.moved, []);
  await f.follow({ display: 1 }); await f.follow({ display: 3 });
  assert.deepEqual(f.moved, []);
  await f.follow({ display: 3 });
  assert.deepEqual(f.moved, [3]);
});

test('dragging and disabled follow postpone movement', async () => {
  const f = fixture(); f.setFree(false);
  await f.follow({ display: 2 }); await f.follow({ display: 2 });
  assert.deepEqual(f.moved, []);
  f.setFree(true); await f.follow({ display: 2 });
  assert.deepEqual(f.moved, [2]);
  f.setEnabled(false); await f.follow({ display: 3 }); await f.follow({ display: 3 });
  assert.deepEqual(f.moved, [2]);
});

test('only one screen transition runs at a time, and failed movement can be retried', async () => {
  let release, calls = 0;
  const f = fixture(async () => { calls++; await new Promise(r => release = r); throw Error('display disconnected'); });
  await f.follow({ display: 2 }); const first = f.follow({ display: 2 });
  await f.follow({ display: 3 }); await f.follow({ display: 3 });
  assert.equal(calls, 1);
  release(); await first;
  await f.follow({ display: 3 }); const second = f.follow({ display: 3 });
  assert.equal(calls, 2); release(); await second;
  assert.equal(f.errors.length, 2);
});

test('transition failure restores visibility, frees movement and resumes the chat panel', async () => {
  const c = Object.create(Capri.prototype), events = [];
  Object.assign(c, { root: {}, hidden: false, view:{w:1920,floor:1040},scale:1, head:()=>({x:400,y:500}), wake() {}, onTeleport: x => events.push(x),
    vanish: async () => {}, fx: { clear() {} }, setStance() {}, spot: () => ({}),
    arrive: async () => { throw Error('render failed'); }, settle: async () => {} });
  await assert.rejects(c.jumpScreen(async () => null), /render failed/);
  assert.equal(c.busy, false); assert.equal(c.root.hidden, false);
  assert.deepEqual(events, ['start', 'end']);
});
