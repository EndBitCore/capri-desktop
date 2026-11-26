// Crouched on a window: her hit test finds her folded legs where the shader draws them
import test from 'node:test';
import assert from 'node:assert/strict';
import { crouchSources } from '../src/renderer/js/sprite.js';

const near = (pts, x, y, d = 3) => pts.some((p) => Math.hypot(p.x - x, p.y - y) <= d);

test('her knees and feet, crouched, come from her knees and feet on the cut-out', () => {
  assert.ok(near(crouchSources(58, 178), 96, 300), 'left knee');
  assert.ok(near(crouchSources(178, 174), 138, 300), 'right knee');
  assert.ok(near(crouchSources(98, 250), 100, 418), 'left foot');
  assert.ok(near(crouchSources(140, 252), 164, 418), 'right foot');
});

test('her body is hunched: a point above her waist comes from higher up on the cut-out', () => {
  const [body] = crouchSources(118, 150, { hunch: 12 });
  assert.equal(Math.round(body.y), 138);
  assert.ok(!crouchSources(118, 300).some((p) => p.y <= 236 && p.x === 118), 'nothing of her body below the ledge');
});

test('her knees open and close with kickL / kickR', () => {
  assert.ok(!near(crouchSources(58, 178, { kickL: 0.3 }), 96, 300));
});

test('sitting sideways: thighs along the ledge, shins hanging over it, swinging on the knee', async () => {
  const { legPose } = await import('../src/renderer/js/sprite.js');
  const side = { crouch: 2 };
  assert.ok(near(crouchSources(52, 232, side), 96, 300), 'left knee, out along the ledge');
  assert.ok(near(crouchSources(44, 330, side), 100, 418), 'left foot, below the ledge');
  const still = legPose(side).L;
  const kicked = legPose({ ...side, kickL: 0.4 }).L;
  assert.deepEqual(kicked.knee, still.knee, 'the knee stays on the ledge');
  assert.notDeepEqual(kicked.foot, still.foot, 'the foot swings');
});

test('hunched with her legs tucked to the side (3)', () => {
  assert.ok(near(crouchSources(40, 252, { crouch: 3 }), 96, 300), 'left knee, out to the side');
  assert.ok(near(crouchSources(100, 276, { crouch: 3 }), 100, 418), 'left foot, folded back under her');
});
