import assert from 'node:assert/strict';
import test from 'node:test';
import { dischargeShape } from '../src/renderer/js/discharge-shape.mjs';

test('discharges keep their anchors and progress toward the target', () => {
  for (const length of [0, 20, 64, 300, 2400]) {
    for (const random of [() => 0, () => 0.5, () => 0.999]) {
      const { pts, cum, len, hairs, ph, sp } = dischargeShape(length, 6, random);
      assert.deepEqual(pts[0], [0, 0, 1]);
      assert.deepEqual(pts.at(-1), [1000, 0, 1]);
      assert.ok(pts.every(([x, y, width], i) => Number.isFinite(y) && width > 0 &&
        (i === 0 || (x > pts[i - 1][0] && cum[i] > cum[i - 1]))));
      assert.equal(cum.at(-1), len);
      assert.equal(ph.length, pts.length);
      assert.equal(sp.length, pts.length);
      assert.equal(hairs.length, 5);
      for (const hair of hairs) {
        assert.ok(hair.at > 0 && hair.at <= 1);
        assert.ok(pts.some(([x, y]) => x === hair.pts[0][0] && y === hair.pts[0][1]));
      }
    }
  }
});
