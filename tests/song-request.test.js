'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { songRequest, chooseMusicQuery, videoCandidates, selectVideo } = require('../src/main/song-request');
test('full multiline title and artist survive a shortened tool query', () => {
  const text = 'включи\n# Это было так давно от living tobstone';
  const request = songRequest(chooseMusicQuery('Это было так давно', text));
  assert.equal(request.title, "It's Been So Long");
  assert.equal(request.artist, 'The Living Tombstone');
});
test('artist match wins over the first namesake result and unsolicited covers', () => {
  const request = songRequest("It's Been So Long by The Living Tombstone");
  const candidates = [
    { id: 'wrongartist', title: "It's Been So Long", artist: 'Someone Else' },
    { id: 'coverartist', title: "The Living Tombstone It's Been So Long Cover", artist: 'Cover Channel' },
    { id: 'rightartist', title: "It's Been So Long", artist: 'The Living Tombstone' },
  ];
  assert.equal(selectVideo(request, candidates).id, 'rightartist');
  assert.equal(selectVideo(request, candidates.slice(0, 1)), null);
});
test('reads multiple video titles and owners, including escaped quotes', () => {
  const html = ['one', 'two'].map((word, i) => `"videoRenderer":${JSON.stringify({ videoId: `${word}12345678`, title: { runs: [{ text: `Song "${word}"` }] }, ownerText: { runs: [{ text: `Artist ${i}` }] } })}`).join(',');
  const videos = videoCandidates(html);
  assert.equal(videos.length, 2);
  assert.equal(videos[1].title, 'Song "two"');
  assert.equal(videos[1].artist, 'Artist 1');
});
