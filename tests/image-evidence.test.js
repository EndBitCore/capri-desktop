'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { lookup } = require('../src/main/image-evidence');

test('descriptions and result filtering come directly from sources without generation', () => {
  const { present } = require('../src/main/image-evidence');
  const found = { sources: [{ title: 'Song by Artist', snippet: 'Original recording.', url: 'https://example.com/song' }], images: [], match: '', unavailable: false };
  assert.equal(present(found).text, 'Song by Artist\n\nOriginal recording.');
  assert.equal(present(found, 'artist').sources.length, 1);
  assert.equal(present(found, 'unrelated').sources.length, 0);
  assert.match(present(found, 'unrelated').text, /нет такого текста/);
});

test('a Google description takes priority over unrelated result headlines without a model', async () => {
  const { present } = require('../src/main/image-evidence');
  const url = 'https://www.google.com/search?udm=26&vsrid=current';
  const found = await lookup(Buffer.from('crop'), {
    lens: async () => ({ url, text: '', sources: [], description: { title: 'Identified object', text: 'Google description of this object.' } }),
    api: () => assert.fail('A Google description does not need another lookup'),
  });
  const result = present(found);
  assert.equal(result.text, 'Identified object\n\nGoogle description of this object.');
  assert.equal(result.searchUrl, url);
  assert.equal(present(found, 'description').text, result.text);
});

test('a successful Lens result bypasses API failures and bounds model evidence', async () => {
  const found = await lookup(Buffer.from('crop'), {
    lens: async () => ({ text: 'description '.repeat(1000), sources: [{ title: 'Track and artist', url: 'https://example.com/song' }], images: [] }),
    api: () => assert.fail('API fallback must not run after Lens success'),
  });
  assert.equal(found.sources[0].title, 'Track and artist');
  assert.ok(found.evidence.length <= 2800);
  assert.match(found.evidence, /Google Lens/);
});

test('Lens failures use the bounded fallback and service errors never become model evidence', async () => {
  const found = await lookup(Buffer.from('crop'), {
    lens: async () => { throw Error('Lens timeout'); },
    api: async (_image, options) => {
      assert.equal(options.skipCharacters, true);
      assert.ok(options.signal instanceof AbortSignal);
      return { anime: null, sauce: [], errors: ['SauceNAO HTTP 403'] };
    },
  });
  assert.equal(found.unavailable, true);
  assert.doesNotMatch(found.evidence, /403|timeout|интернет/);
  assert.equal(found.sources.length, 0);
});

test('cancelling Lens cancels the whole search without a fallback upload', async () => {
  const controller = new AbortController();
  await assert.rejects(lookup(Buffer.from('crop'), {
    signal: controller.signal,
    lens: async () => { controller.abort(); throw controller.signal.reason; },
    api: () => assert.fail('Cancelled operation cannot upload to another service'),
  }), { name: 'AbortError' });
});
