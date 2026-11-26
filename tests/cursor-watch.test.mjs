import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { watchCursor } from '../src/renderer/js/cursor-watch.js';
const flush = () => new Promise(resolve => setImmediate(resolve));

test('cursor polling never queues requests while a renderer IPC sample is pending', async () => {
  let reads = 0, resolve, next, schedules = 0;
  const points = [];
  const stop = watchCursor({ read: () => { reads++; return new Promise(r => { resolve = r; }); },
    onPoint: p => points.push(p), schedule: fn => { schedules++; next = fn; return 1; }, cancel() {} });
  await flush(); assert.equal(reads, 1); assert.equal(schedules, 0);
  resolve({ x: 10, y: 20 }); await flush();
  assert.equal(points.length, 1); assert.equal(schedules, 1);
  next(); assert.equal(reads, 2); assert.equal(schedules, 1);
  stop(); resolve({ x: 30, y: 40 }); await flush();
  assert.equal(points.length, 1); assert.equal(schedules, 1);
});

test('failed cursor samples recover and stopping cancels the next sample', async () => {
  let next, reads = 0, cancelled;
  const points = [];
  const stop = watchCursor({ read: async () => { if (++reads === 1) throw Error('temporarily unavailable'); return { x: -40, y: 60 }; },
    onPoint: p => points.push(p), schedule: fn => { next = fn; return 7; }, cancel: id => { cancelled = id; } });
  await flush(); assert.equal(reads, 1);
  await next(); assert.deepEqual(points, [{ x: -40, y: 60 }]);
  stop(); assert.equal(cancelled, 7);
});

test('transparent windows never opt into the global forwarding mouse hook', () => {
  for (const file of ['main.js', 'pointer-overlay.js', 'farewell-screens.js']) {
    const source = fs.readFileSync(new URL('../src/main/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /forward:\s*true/, file);
  }
});
