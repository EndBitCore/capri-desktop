import test from 'node:test';
import assert from 'node:assert/strict';
import { ambientAllowed, rememberAmbient } from '../src/renderer/js/ambient-policy.mjs';

test('rare ambient lines wait ten minutes between background remarks', () => {
  const msg = { kind: 'info', line: 'A line', ambient: true };
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 600_001, lastAt: 1 }), true);
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 600_000, lastAt: 1 }), false);
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 30_000 }), true);
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 29_999 }), false);
});

test('ambient is off by default and the retired normal mode stays blocked', () => {
  const msg = { kind: 'info', line: 'A line', ambient: true };
  assert.equal(ambientAllowed(msg, { now: 900_000 }), false);
  assert.equal(ambientAllowed(msg, { mode: 'off', now: 900_000 }), false);
  assert.equal(ambientAllowed(msg, { mode: 'normal', now: 45_000 }), false);
  assert.equal(ambientAllowed(msg, { mode: 'normal', now: 44_999 }), false);
});

test('ambient pauses during dialogue and shortly after a user message', () => {
  const msg = { kind: 'info', line: 'A line', ambient: true };
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 600_000, dialogueOpen: true }), false);
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 600_000, lastUserAt: 300_001 }), false);
});

test('repeated lines stay muted for thirty minutes and history stays bounded', () => {
  const msg = { kind: 'info', line: 'Same  line', ambient: true };
  const history = [{ key: 'same line', at: 1 }];
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 1_000_000, lastAt: 1, history }), false);
  assert.equal(ambientAllowed(msg, { mode: 'rare', now: 1_800_001, lastAt: 1, history }), true);
  const many = Array.from({ length: 70 }, (_, i) => ({ key: String(i), at: i }));
  assert.equal(rememberAmbient(many, 'last', 100).length, 64);
});

test('essential notices and explicit replies bypass ambient gating', () => {
  for (const kind of ['alert', 'error', 'remind']) {
    assert.equal(ambientAllowed({ kind, line: 'Urgent', ambient: true }, { mode: 'off' }), true);
  }
  assert.equal(ambientAllowed({ kind: 'info', line: 'Reply', ambient: true, reply: 'Full reply' }, { mode: 'off' }), true);
  assert.equal(ambientAllowed({ kind: 'info', line: 'User action', actions: [{}], ambient: true }, { mode: 'off' }), true);
  assert.equal(ambientAllowed({ kind: 'chat', line: 'Chat', ambient: true }, { mode: 'off' }), true);
});
