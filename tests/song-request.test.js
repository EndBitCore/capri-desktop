'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { backgroundRecording, musicPreference, songRequest, chooseMusicQuery, videoCandidates, selectVideo } = require('../src/main/song-request');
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

test('a favorite or unspecified track asks for a preference, and the reply retains the task', () => {
  const { taskIntent } = require('../src/main/task-intent');
  assert.equal(musicPreference('Капри, включи свою любимую песню на YouTube!'), 'favorite');
  assert.equal(musicPreference('включи музыку'), 'unspecified');
  assert.equal(musicPreference('Включи песню «Enjoy the Silence»'), null);
  const messages = [
    { role: 'user', content: 'включи свою любимую песню' },
    { role: 'assistant', content: 'Какое у тебя сейчас настроение для музыки?' },
    { role: 'user', content: 'выбери сама' },
  ];
  assert.match(taskIntent('выбери сама', messages).request, /включи свою любимую песню\nУточнение пользователя: выбери сама/);
  assert.equal(taskIntent('выбери сама', messages).music, true);
});

test('only an exact recording plays and the artist channel wins over an unverified upload', () => {
  const track = songRequest('Depeche Mode — Enjoy the Silence');
  const bad = [
    { id: 'partial', title: 'Enjoy the Silence Again', artist: 'Depeche Mode', official: true },
    { id: 'similar', title: 'Enjoy Silence', artist: 'Depeche Mode', official: true },
    { id: 'cover', title: 'Enjoy the Silence (cover)', artist: 'Depeche Mode' },
    { id: 'namesake', title: 'Enjoy the Silence', artist: 'Other Artist - Topic', views: 10000 },
  ];
  assert.equal(selectVideo(track, bad), null);
  const reupload = { id: 'reupload', title: 'Enjoy the Silence', artist: 'Depeche Mode', views: 20 };
  const official = { id: 'official', title: 'Depeche Mode - Enjoy The Silence (Official Music Video)', artist: 'Depeche Mode', official: true };
  assert.equal(selectVideo(track, [...bad, reupload, official]), official);
  assert.equal(selectVideo(songRequest('Enjoy the Silence'), [official, bad.at(-1)]), null);
  assert.equal(selectVideo(songRequest('Enjoy the Silence'), [reupload]), null);
});

test('a description of calm background music delegates the selection', () => {
  for (const prompt of [
    'включи какой-нибудь спокойный мелодинофон.',
    'включи спокойную музыку на фон.',
    'включи какую нибуть спокойную музыку',
    'включи какую нибудь спокойную музыку',
    'включи какую-нибудь спокойную музыку',
    'включи фоновую музыку',
    'что-нибудь спокойное',
    'на фон',
  ]) assert.equal(backgroundRecording(prompt)?.id, 'UfcAVejslrU', prompt);
  for (const prompt of ['Фон', 'спокойная ночь от Кино', 'Тихий океан', 'Включи «Спокойную музыку»', 'Включи «Нибуть» от Группы', 'включи какую нибуть песню от Кино', 'включи спокойную музыку, затем открой Steam']) {
    assert.equal(backgroundRecording(prompt), null, prompt);
  }
  assert.equal(backgroundRecording('спокойная музыка', { command: true }), null);
});

test('speech normalization repairs a fused background command without rewriting names', () => {
  const { fix } = require('../src/main/speechfix');
  assert.equal(fix('Включи какой-нибудь спокойный мелодинофон.'), 'Включи какую-нибудь спокойную музыку на фон.');
  assert.equal(fix('Включи «Спокойный мелодинофон» от Группы.'), 'Включи «Спокойный мелодинофон» от Группы.');
  assert.equal(fix('Это спокойный мелодинофон?'), 'Это спокойный мелодинофон?');
});

test('verified label uploads can match explicit artist credits, while copycat titles cannot', () => {
  const request = songRequest('Weightless by Marconi Union');
  const upload = { id: 'label-upload', title: 'Marconi Union - Weightless (Official Video)', artist: 'JustMusicTV' };
  assert.equal(selectVideo(request, [upload]), null);
  const verified = { ...upload, verified: true };
  assert.equal(selectVideo(request, [verified]), verified);
  assert.equal(selectVideo(request, [{ ...verified, title: 'Another Artist - Weightless (Official Video)' }]), null);
});

test('genres and listening purposes select music without treating named recordings as genres', () => {
 const {musicSelection,selectMusicMix}=require('../src/main/song-request');
 for(const prompt of ['включи lofi','включи лофи','поставь джаз','музыку для работы','play ambient','lo-fi']) assert.ok(musicSelection(prompt),prompt);
 for(const prompt of ['Включи «Jazz»','lofi by Someone','Queen — Jazz','открой блокнот','спокойная ночь от Кино']) assert.equal(musicSelection(prompt),null,prompt);
 const selection=musicSelection('lofi');
 const good={id:'credible',title:'lofi hip hop radio - beats to study',views:500000,verified:true};
 assert.equal(selectMusicMix(selection,[{title:'lofi tutorial',views:9999999},{title:'Random song',views:9999999},good]),good);
 assert.equal(selectMusicMix(selection,[{title:'lofi mix',views:5}]),null);
});

test('browser music commands preserve the destination, context and spoken title', () => {
  const { musicCommand, musicFromContext } = require('../src/main/song-request');
  assert.equal(musicCommand('включи песню').needsTitle, true);
  assert.equal(musicCommand('включи песню Enjoy the Silence').query, 'Enjoy the Silence');
  assert.deepEqual(musicCommand('открой эту песню в браузере'), { autoplay: false, destination: 'preferred', reference: true });
  assert.equal(musicCommand('открой эту песню в личном браузере').destination, 'capri');
  assert.equal(musicCommand('открой эту песню в браузере по умолчанию').destination, 'system');
  assert.equal(musicCommand('Призрачный поезд / Хацунэ Мику откройв браузере').query, 'Призрачный поезд by Хацунэ Мику');
  assert.equal(musicCommand('включи песню и открой Steam'), null);
  const user = { role: 'user', content: 'открой эту песню в браузере' };
  assert.deepEqual(musicFromContext([{ role: 'user', content: 'включи песню Enjoy the Silence' }, user]), { query: 'Enjoy the Silence' });
  assert.deepEqual(musicFromContext([{ role: 'assistant', content: 'https://youtu.be/abcdefghijk' }, user]), { videoId: 'abcdefghijk' });
  assert.equal(musicFromContext([user]), null);
});
