'use strict';
// A picture looked up on the internet: SauceNAO and Yandex read right, with the network faked.
const test = require('node:test');
const assert = require('node:assert/strict');
const search = require('../src/main/imagesearch');

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => body });

test('SauceNAO: the good matches, with the character names', async () => {
  const r = await search.saucenao(Buffer.from('jpg'), { fetchImpl: async () => reply({ results: [
    { header: { similarity: '93.1' }, data: { title: 'Lucy', characters: 'lucyna kushinada', material: 'cyberpunk: edgerunners', creator: ['someone'], ext_urls: ['https://danbooru.donmai.us/post/show/1'] } },
    { header: { similarity: '41' }, data: { title: 'noise' } },
  ] }) });
  assert.equal(r.length, 1);
  assert.equal(r[0].characters, 'lucyna kushinada');
});

test('Yandex: what it says the picture shows, and the pages with it', () => {
  const html = '<div data-state="{&quot;CbirTags&quot;:{&quot;tags&quot;:[{&quot;text&quot;:&quot;ребекка киберпанк&quot;}]},&quot;sites&quot;:[{&quot;title&quot;:&quot;Rebecca | Cyberpunk Wiki&quot;,&quot;description&quot;:&quot;Rebecca is a character&quot;,&quot;thumb&quot;:{},&quot;url&quot;:&quot;https://cyberpunk.fandom.com/wiki/Rebecca&quot;}]}">';
  const y = search.parseYandex(html.replace(/&quot;/g, '"'));
  assert.deepEqual(y.tags, ['ребекка киберпанк']);
  assert.equal(y.sites[0].title, 'Rebecca | Cyberpunk Wiki');
  assert.equal(y.sites[0].url, 'https://cyberpunk.fandom.com/wiki/Rebecca');
});

test('the brief: names only from what was found, else "say so"', () => {
  assert.match(search.brief({ anime: null, sauce: [], yandex: { tags: ['ребекка киберпанк'], sites: [] }, errors: [] }), /shows: ребекка киберпанк/);
  assert.match(search.brief({ anime: null, sauce: [], yandex: null, errors: ['Yandex: HTTP 403'] }), /Nothing found[\s\S]*do not guess/);
});
