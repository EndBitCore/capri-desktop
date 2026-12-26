import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hear, Gate, wakeRest } from '../src/renderer/js/hear.js';
import settings from '../src/main/settings-contract.js';

test('capture requires the chosen mic and uses the system default only when requested', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  });
  Object.defineProperty(globalThis, 'navigator', { configurable:true, value:{
    mediaDevices:{getUserMedia: async ({audio}) => audio}
  }});
  const hear = new Hear({host:{}});
  hear.tune({micId:'physical'});
  assert.deepEqual((await hear.open()).deviceId, {exact:'physical'});
  hear.error = 'nomic';
  assert.equal(hear.tune({micId:''}), true);
  assert.equal((await hear.open()).deviceId, undefined);
});

test('custom wake names replace Capri, preserve the request and match whole names', () => {
  const words = ['астра', 'мой помощник', 'а+б'];
  assert.equal(wakeRest('Эй, АСТРА, открой браузер', words), 'открой браузер');
  assert.equal(wakeRest('мой   помощник! привет', words), 'привет');
  assert.equal(wakeRest('астра', words), '');
  assert.equal(wakeRest('астральный', words), null);
  assert.equal(wakeRest('капри привет', words), null);
  assert.equal(wakeRest('а+б привет', words), 'привет');
  assert.equal(wakeRest('аааб привет', words), null);
  assert.equal(wakeRest('капри привет', []), null);
  assert.equal(wakeRest('эй капри, привет'), 'привет');
});
test('manual threshold and gain change live without reopening the microphone', () => {
  const hear = new Hear({ host: {} });
  hear.stream = {};
  assert.equal(hear.tune({ gate: 20, sens: 'low', boost: 150 }), false);
  assert.equal(hear.gate.threshold, 20 / 800);
  assert.equal(hear.boost, 1.5);
  assert.equal(hear.tune({ gate: 0, sens: 'high', boost: 100 }), false);
  assert.equal(hear.tune({ clean: false, echo: false }), true);
});

test('pause after the answer stores whole seconds from zero to ten', () => {
  for (const value of [0, 3, 10]) assert.equal(settings.acceptsSetting('micReplyDelay', value), false);
  for (const value of ['3', -1, 1.5, 11]) assert.equal(settings.acceptsSetting('micReplyDelay', value), false);
});
test('sensitivity affects the automatic threshold; explicit manual threshold remains exact', () => {
  const low = new Gate({ sens: 'low' }), high = new Gate({ sens: 'high' });
  assert.ok(low.threshold > high.threshold);
  low.tune({ gate: 15, sens: 'low' }); high.tune({ gate: 15, sens: 'high' });
  assert.equal(low.threshold, high.threshold);
});

test('wake waiting can finish earlier without changing the configured conversation pause', () => {
  const gate = new Gate({ hang: 0.9, gate: 10 });
  gate.feed(0.1, 0.128); gate.feed(0.1, 0.128);
  gate.feed(0.1, 0.128);
  for (let i = 0; i < 3; i++) assert.equal(gate.feed(0, 0.128, 0.45), null);
  assert.equal(gate.feed(0, 0.128, 0.45), 'end');
  assert.equal(gate.hang, 0.9);
});

test('an immediate quiet voice is detected during initial microphone calibration', () => {
  const gate = new Gate();
  assert.equal(gate.feed(0.018, 0.128), null);
  assert.equal(gate.feed(0.018, 0.128), 'start');
  gate.feed(0.018, 0.128);
  assert.ok(gate.long);
  assert.ok(gate.noise < 0.006);
});
