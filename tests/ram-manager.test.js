'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { releaseIdleBrain } = require('../src/main/ram-manager');

const GB = 1024 ** 3;
test('local brain releases RAM after idle time, sooner under memory pressure', () => {
  const base = { now: 20 * 60_000, lastUse: 0, total: 16 * GB, free: 8 * GB, busy: false };
  assert.equal(releaseIdleBrain({ ...base, lastUse: 4 * 60_000 }), true);
  assert.equal(releaseIdleBrain({ ...base, lastUse: 10 * 60_000 }), false);
  assert.equal(releaseIdleBrain({ ...base, lastUse: 16 * 60_000, free: GB }), true);
  assert.equal(releaseIdleBrain({ ...base, lastUse: 16 * 60_000, free: GB, busy: true }), false);
});
