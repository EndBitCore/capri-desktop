import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('click effects received while the sprite loads are shown once it is ready', () => {
  const source = fs.readFileSync(new URL('../src/renderer/js/cursor-click.js', import.meta.url), 'utf8')
    .replace('export function installClickEffect', 'function installClickEffect')
    .replace("new URL('../../../assets/capri/cursor-click.webp', import.meta.url).href", "'sprite.webp'");
  let command, loaded, imageInstance;
  const canvases = [];
  class ImageMock {
    constructor() { imageInstance = this; this.complete = false; this.naturalWidth = 0; }
    addEventListener(name, callback) { if (name === 'load') loaded = callback; }
    set src(value) { this.url = value; }
  }
  const sandbox = {
    Image: ImageMock,
    URL,
    document: {
      body: { append: canvas => canvases.push(canvas) },
      querySelectorAll: () => [],
      createElement: () => ({ style: {}, dataset: {}, setAttribute() {}, getContext: () => ({ clearRect() {}, drawImage() {} }), remove() { this.isConnected = false; }, isConnected: true }),
    },
    performance: { now: () => 0 },
    requestAnimationFrame: () => {},
    setTimeout: () => {},
  };
  vm.runInNewContext(`${source}; globalThis.installClickEffect = installClickEffect`, sandbox);
  sandbox.installClickEffect({ onCommand: callback => { command = callback; } }, () => true, { matches: false });
  command({ name: 'cursorClick', x: 100, y: 120 });
  assert.equal(canvases.length, 0);
  assert.equal(typeof loaded, 'function');
  imageInstance.complete = true;
  imageInstance.naturalWidth = 2000;
  loaded();
  assert.equal(canvases.length, 1);
});
