'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createMoodState } = require('../src/main/mood-state');

test('repeated interactions reinforce mood and then recover', () => {
  const mood = createMoodState();
  const now = 100000;
  mood.add('angry', 'event', now);
  const first = mood.snapshot(now).mix.find(m => m.kind === 'angry').weight;
  mood.add('angry', 'event', now + 5000);
  const second = mood.snapshot(now + 5000).mix.find(m => m.kind === 'angry').weight;
  assert.ok(second > first);
  assert.equal(mood.snapshot(now + 60 * 60000).dominant, 'calm');
});

test('duplicate events are suppressed even when other emotions intervene', () => {
  const mood = createMoodState();
  mood.add('angry', 'event', 10000);
  mood.add('joy', 'dialogue', 11000);
  assert.equal(mood.add('angry', 'event', 12000), null);
});

test('interaction memory zero ignores stored events', () => {
  const mood = createMoodState();
  mood.add('angry', 'event', 10000);
  mood.configure('neutral', { moodMemory: 0 });
  assert.deepEqual(mood.snapshot(10000).mix, [{ kind: 'calm', weight: 1 }]);
});
test('configured onset, recovery and reaction cooldown affect real interactions', () => {
  const mood = createMoodState();
  mood.configure('neutral', { moodSmoothness: 100, moodRecovery: 1, moodCooldown: 60 });
  mood.add('joy', 'event', 100000);
  const early = mood.snapshot(100000).mix.find(part => part.kind === 'joy').weight;
  const later = mood.snapshot(110000).mix.find(part => part.kind === 'joy').weight;
  assert.ok(later > early);
  assert.equal(mood.interaction(110000).behavior.react, true);
  assert.equal(mood.interaction(120000).behavior.react, false);
  assert.equal(mood.interaction(180000).behavior.react, true);
  assert.equal(mood.snapshot(1000000).dominant, 'calm');
  mood.configure('neutral', { moodIntensity: 0 });
  assert.equal(mood.interaction(1000000).behavior.react, false);
});
test('one hold can fill a mixed mood without issuing repeated updates', () => {
  const mood = createMoodState();
  mood.test('calm');
  mood.test('joy', true, 20);
  const result = mood.snapshot();
  assert.equal(result.dominant, 'joy');
  assert.ok(result.mix.find(part => part.kind === 'joy').weight > 0.94);
  mood.test(null);
  assert.equal(Boolean(mood.snapshot().preview), false);
});
test('recent emotions blend and fade to calm after restart', () => {
  const mood = createMoodState();
  mood.add('angry', 'event', 1000000);
  const saved = mood.add('joy', 'dialogue', 1010000);
  const state = mood.snapshot(1010000);
  assert.ok(state.mix.some(m => m.kind === 'angry' && m.weight > .2));
  assert.ok(state.mix.some(m => m.kind === 'joy' && m.weight > .2));
  assert.ok(Math.abs(state.mix.reduce((sum, m) => sum + m.weight, 0) - 1) < .001);
  assert.equal(createMoodState(saved).snapshot(1010000 + 60 * 60000).dominant, 'calm');
});
test('event aliases work, invalid states are ignored and repeated updates are bounded', () => {
  const mood = createMoodState();
  assert.equal(mood.add('unknown'), null);
  mood.add('dizzy', 'event', 10000);
  assert.equal(mood.snapshot(10000).dominant, 'sad');
  assert.equal(mood.add('dizzy', 'event', 10001), null);
  let saved;
  for (let i = 0; i < 30; i++) saved = mood.add(i % 2 ? 'joy' : 'sad', 'dialogue', 20000 + i * 5000);
  assert.equal(saved.length, 12);
});

test('manual preview replaces or blends colours and restores the live state without saving tests', () => {
  const mood = createMoodState();
  const saved = mood.add('sad', 'event', 10000);
  assert.equal(mood.test('angry'), true);
  assert.deepEqual(mood.snapshot(10000).mix, [{ kind: 'angry', weight: 1 }]);
  mood.test('joy', true);
  assert.deepEqual(mood.snapshot(10000).mix, [{ kind: 'angry', weight: .5 }, { kind: 'joy', weight: .5 }]);
  mood.test('joy', true);
  assert.equal(mood.snapshot(10000).mix[0].weight, 2 / 3);
  assert.equal(mood.test('invalid'), false);
  assert.equal(mood.snapshot(10000).dominant, 'joy');
  assert.equal(createMoodState(saved).snapshot(10000).dominant, 'sad');
  mood.test('calm');
  assert.deepEqual(mood.snapshot(10000).mix, [{ kind: 'calm', weight: 1 }]);
  assert.equal(mood.add('angry', 'dialogue', 20000), null);
  mood.add('curious', 'event', 20000);
  mood.test(null);
  assert.equal(mood.snapshot(20000).preview, undefined);
  assert.ok(mood.snapshot(20000).mix.some(part => part.kind === 'curious'));
  assert.ok(mood.snapshot(20000).mix.some(part => part.kind === 'sad'));
});

test('none style always reports a calm mix, including during preview', () => {
  const mood = createMoodState();
  mood.add('sad', 'user', 10000);
  mood.configure('none');
  assert.deepEqual(mood.snapshot(10000).mix, [{ kind: 'calm', weight: 1 }]);
  mood.test('tease');
  assert.deepEqual(mood.snapshot(10000).mix, [{ kind: 'calm', weight: 1 }]);
  assert.equal(mood.snapshot(10000).dominant, 'calm');
  assert.equal(mood.snapshot(10000).styleWeight, 0);
});
