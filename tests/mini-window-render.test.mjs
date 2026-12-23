import test from 'node:test';
import assert from 'node:assert/strict';
import { drawWindowCel, loadWindowCels } from '../src/renderer/js/window-cels.mjs';

test('mini crossing reuses held artwork and bounds its texture for large windows', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let paints = 0, composites = 0;
  const surface = { getContext: () => ({ drawImage() { paints++; } }) };
  const oldImage = globalThis.Image, oldDocument = globalThis.document;
  globalThis.Image = class { naturalWidth = 100; };
  globalThis.document = { createElement: () => surface };
  t.after(() => { globalThis.Image = oldImage; globalThis.document = oldDocument; });
  loadWindowCels(['open', 'window_glitch']);
  const ctx = { globalAlpha: 1, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    drawImage() { composites++; } };
  const effect = { type: 'miniInterference', background: true, frames: 6,
    rect: () => ({ x: 0, y: 0, w: 3840, h: 2160 }), covers: () => [] };
  drawWindowCel(ctx, effect, .01);
  drawWindowCel(ctx, effect, .02);
  assert.deepEqual([surface.width, surface.height], [960, 540]);
  assert.equal(paints, 2);
  assert.equal(composites, 2);
  drawWindowCel(ctx, effect, .2);
  assert.equal(paints, 4);
  effect.covers = () => [effect.rect()];
  drawWindowCel(ctx, effect, .4);
  assert.equal(paints, 4);
  assert.equal(composites, 3);
});
