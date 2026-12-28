'use strict';
// Music: what Windows says is playing.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const load = Module._load;
Module._load = function (req, ...rest) { return req === 'electron' ? {} : load.call(this, req, ...rest); };
const music = require('../src/main/music');
const { musicKind } = require('../src/main/music-kind');

test('playback alone is not music, while YouTube track and podcast metadata are distinguished', () => {
  assert.equal(musicKind({ playing: true, title: 'Weekend vlog' }), 'unknown');
  assert.equal(musicKind({ title: '(MV) Dead Weight - ft. Kasane Teto【SV2 Cover】' }), 'music');
  assert.equal(musicKind({ genre: 'Music', title: 'Untitled' }), 'music');
  assert.equal(musicKind({ app: 'Spotify.exe', title: 'Music podcast interview' }), 'speech');
});

test('the playing player comes first, whatever PowerShell put before the JSON', () => {
  const list = music.parse('noise\n[{"app":"chrome","playing":false,"title":"a"},{"app":"Spotify.exe","playing":true,"title":" Night City ","artist":"R.E.L."}]');
  assert.equal(list[0].app, 'Spotify.exe');
  assert.equal(list[0].title, 'Night City');
  assert.deepEqual(music.parse('garbage'), []);
});

test('shell preview and Capri media sessions are ignored', () => {
  const rows = ['PowerToys.Peek.exe', 'QuickLook', 'explorer.exe', 'Capri.exe', 'capri.desktop'].map(app => ({ app, playing: true, title: 'Preview' }));
  rows.push({ app: 'Spotify.exe', playing: true, title: 'Song' });
  assert.deepEqual(music.parse(JSON.stringify(rows)).map(row => row.app), ['Spotify.exe']);
});
