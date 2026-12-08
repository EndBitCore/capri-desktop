'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { searchImage } = require('../src/main/browser-image-search');

test('Lens directly uploads the current crop without loading the homepage first', async () => {
  const wc = new EventEmitter();
  let uploads = 0;
  const result = 'https://www.google.com/search?udm=26&vsrid=current';
  wc.getURL = () => result;
  wc.loadURL = async (url, options) => {
    uploads++;
    assert.match(url, /^https:\/\/lens.google.com\/v3\/upload\?/);
    assert.ok(options.postData[0].bytes.includes(Buffer.from('current crop')));
    assert.match(options.extraHeaders, /multipart\/form-data/);
    wc.emit('did-navigate-in-page', {}, result, false);
    wc.emit('did-navigate', {}, result);
  };
  wc.executeJavaScript = async () => ({ text: 'song', sources: [{ title: 'song by artist', url: 'https://example.com/song' }], images: [] });
  const found = await searchImage(wc, Buffer.from('current crop'), new AbortController().signal);
  assert.equal(found.url, result);
  assert.equal(uploads, 1);
  assert.equal(wc.eventNames().length, 0);
});

test('Lens recognizes a challenge and cancels pending uploads with clean listeners', async () => {
  const wc = new EventEmitter();
  wc.loadURL = async () => { wc.emit('did-navigate', {}, 'https://www.google.com/sorry/index'); };
  assert.equal((await searchImage(wc, Buffer.from('crop'), new AbortController().signal)).blocked, true);
  assert.equal(wc.eventNames().length, 0);
  wc.loadURL = async () => {};
  const controller = new AbortController();
  const pending = searchImage(wc, Buffer.from('crop'), controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(wc.eventNames().length, 0);
});
