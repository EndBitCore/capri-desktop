import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { inferEmotion, moodNote } from '../src/renderer/js/mood-behavior.js';
const require = createRequire(import.meta.url);
const { createMoodState, STYLE_MIX } = require('../src/main/mood-state');

test('every visible mood can arise from text without a model tag', () => {
  for (const [text, expected] of [
    ['Открыл документ.', 'calm'], ['Я злюсь: это несправедливо.', 'angry'],
    ['Ура, получилось!', 'joy'], ['Ха-ха, забавно.', 'laugh'],
    ['Я шучу, это подкол.', 'tease'], ['Интересно, как работает память?', 'curious'],
    ['Ого, вот это находка!', 'surprise'], ['Не терпится, погнали!', 'excited'],
    ['Ты меня смущаешь.', 'shy'], ['Мне грустно и одиноко.', 'sad'],
  ]) assert.equal(inferEmotion(text), expected, text);
  assert.equal(inferEmotion('[[feel: excited]] Готова.'), 'excited');
  assert.equal(inferEmotion(''), '');
});

test('style contributes exactly a quarter and switching style does not accumulate emotions', () => {
  const state = createMoodState();
  state.add('sad', 'user', 10000);
  state.configure('neutral');
  const baseline = state.snapshot(10000);
  for (const style of ['capri', 'sweet', 'neutral', 'strict']) {
    state.configure(style);
    const current = state.snapshot(10000);
    assert.equal(current.styleWeight, .25);
    assert.ok(Math.abs(current.mix.reduce((sum, p) => sum + p.weight, 0) - 1) < 1e-10);
    assert.equal(current.dominant, 'sad', 'Current sadness must override a cheerful style');
  }
  state.configure('none');
  const none = state.snapshot(10000);
  assert.equal(none.dominant, 'calm');
  assert.deepEqual(none.mix, [{ kind: 'calm', weight: 1 }]);
  assert.equal(none.styleWeight, 0);
  state.configure('neutral');
  assert.deepEqual(state.snapshot(10000), baseline);
});

test('one emotion fades visibly into calm rather than staying at 100 percent', () => {
  const state = createMoodState();
  state.add('shy', 'dialogue', 10000);
  const weight = time => state.snapshot(time).mix.find(p => p.kind === 'shy')?.weight || 0;
  assert.ok(weight(10000) < 1);
  assert.ok(weight(100000) < weight(10000));
  assert.equal(state.snapshot(610000).dominant, 'calm');
});

test('observed screen mood is weaker than direct dialogue and manual preview is temporary', () => {
  const state = createMoodState();
  state.add('sad', 'user', 10000);
  state.add('excited', 'screen', 10000);
  assert.equal(state.snapshot(10000).dominant, 'sad');
  state.configure('sweet');
  state.test('angry');
  assert.equal(state.add('shy', 'screen', 10001), null);
  assert.deepEqual(state.snapshot(10001).mix, [{kind:'angry', weight:1}]);
  state.test(null);
  assert.equal(state.snapshot(10001).dominant, 'sad');
});

test('automatic prompts carry the mix and permit a change instead of demanding repetition', () => {
  const state = createMoodState();
  state.configure('sweet');
  const prompt = moodNote(state.snapshot(10000));
  assert.match(prompt, /25%/);
  assert.match(prompt, /Previous mood is context, not a target to repeat/);
  assert.match(prompt, /calm/);
  assert.match(prompt, /joy/);
});
