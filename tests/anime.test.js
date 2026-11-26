'use strict';
// "Who is this?": trace.moe finds the show, AniList its characters; the network faked.
const test = require('node:test');
const assert = require('node:assert/strict');
const anime = require('../src/main/anime');

const reply = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const fake = (sim) => async (url) => (url.includes('trace.moe')
  ? reply({ result: [{ anilist: { id: 120377, title: { english: 'Cyberpunk: Edgerunners', romaji: 'Cyberpunk: Edgerunners', native: 'サイバーパンク エッジランナーズ' }, synonyms: [] }, episode: 6, from: 754.2, similarity: sim }] })
  : reply({ data: { Media: { characters: { edges: [{ role: 'MAIN', node: { name: { full: 'Lucy', native: 'ルーシー' }, gender: 'Female', description: 'A netrunner with ~!spoiler!~ white hair and red-tipped eyes.' } }] } } } }));

test('a frame of a show: its title, the episode, the minute, and who is in it', async () => {
  const r = await anime.identify([Buffer.from('jpeg')], { fetchImpl: fake(0.97) });
  assert.equal(r.sure, true);
  assert.equal(r.episode, 6);
  assert.equal(r.at, '12:34');
  assert.equal(r.characters[0].name, 'Lucy');
  assert.doesNotMatch(r.characters[0].about, /spoiler/);
  assert.match(anime.brief(r), /Cyberpunk: Edgerunners.*episode 6[\s\S]*Lucy \(ルーシー\), main, female: A netrunner/);
});

test('not sure: no characters named from a guess', async () => {
  const r = await anime.identify([Buffer.from('jpeg')], { fetchImpl: fake(0.6) });
  assert.equal(r.sure, false);
  assert.deepEqual(r.characters, []);
  assert.match(anime.brief(r), /NOT sure/);
});

test('the free limit used up: said plainly', async () => {
  const r = await anime.identify([Buffer.from('x')], { fetchImpl: async () => reply({}, 429) });
  assert.equal(r.ok, false);
  assert.match(r.error, /limit/);
});
