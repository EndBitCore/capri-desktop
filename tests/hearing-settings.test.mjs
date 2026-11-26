import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hear, Gate } from '../src/renderer/js/hear.js';
test('manual threshold and gain change live without reopening the microphone', () => {
  const hear = new Hear({ host: {} });
  hear.stream = {};
  assert.equal(hear.tune({ gate: 20, sens: 'low', boost: 150 }), false);
  assert.equal(hear.gate.threshold, 20 / 800);
  assert.equal(hear.boost, 1.5);
  assert.equal(hear.tune({ gate: 0, sens: 'high', boost: 100 }), false);
  assert.equal(hear.tune({ clean: false, echo: false }), true);
});
test('sensitivity affects the automatic threshold; explicit manual threshold remains exact', () => {
  const low = new Gate({ sens: 'low' }), high = new Gate({ sens: 'high' });
  assert.ok(low.threshold > high.threshold);
  low.tune({ gate: 15, sens: 'low' }); high.tune({ gate: 15, sens: 'high' });
  assert.equal(low.threshold, high.threshold);
});
