import test from 'node:test';
import assert from 'node:assert/strict';
import { Hear } from '../src/renderer/js/hear.js';

test('concurrent microphone starts share one capture', async () => {
  const h = new Hear({ host: {} });
  let opens = 0, finish;
  h.startCapture = () => { opens++; return new Promise(r => { finish = r; }); };
  const first = h.start(), second = h.start();
  assert.equal(opens, 1);
  finish(true);
  assert.equal(await first, true);
  assert.equal(await second, true);
});

test('a microphone acquired after stop is released and not activated', async () => {
  const h = new Hear({ host: {} });
  let finish, stopped = 0;
  h.open = () => new Promise(r => { finish = r; });
  const pending = h.start();
  h.stop();
  finish({ getTracks: () => [{ stop: () => stopped++ }] });
  assert.equal(await pending, false);
  assert.equal(stopped, 1);
  assert.equal(h.on, false);
});
