'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('selected image opens Lens directly without model calls or a result window', async () => {
  const source = fs.readFileSync(require.resolve('../src/main/main'), 'utf8');
  const start = source.indexOf('      const id = randomUUID();', source.indexOf('analyze: async (image, action, question, signal, selection)'));
  const end = source.indexOf('      snaps.set(id, image.toJPEG', start);
  let lookups = 0;
  const context = vm.createContext({
    AbortSignal, Map, randomUUID: () => 'current', jpegOf: () => Buffer.from('current image'), snaps: { set: () => assert.fail('Search must not stage a model image') },
    config: { load: () => assert.fail('Search must not load model configuration') },
    require: name => {
      assert.equal(name, './browser-window');
      return { searchImage: async (image, options) => {
        lookups++;
        assert.equal(image.toString(), 'current image');
        assert.ok(options.signal instanceof AbortSignal);
        return { url: 'https://lens.google.com/search' };
      } };
    },
    sayAboutSnapOnce: () => assert.fail('Search must not call a vision model'),
    llm: { chat: () => assert.fail('Search must not call a text model') },
  });
  const analyze = vm.runInContext('(async (image,action,question,signal,selection) => {' + source.slice(start, end) + '})', context);
  const selection = {}, signal = new AbortController().signal;
  const initial = await analyze({}, 'search', '', signal, selection);
  assert.equal(initial.ok, true);
  assert.equal(initial.opened, true);
  assert.equal(lookups, 1);
});
