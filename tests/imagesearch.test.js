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

test('Yandex: current upload response opens the search page by image ID', async () => {
  let page = '';
  const found = await search.yandex(Buffer.from('jpg'), { fetchImpl: async (url, opts) => {
    if (opts.method === 'POST') return reply({ blocks: [{ params: { cbirId: '123/abc', originalImageUrl: 'https://avatars.mds.yandex.net/example' } }] });
    page = url;
    return reply('<div class="CbirTags-Item">Тестовый объект</div>');
  } });
  assert.match(page, /yandex\.com\/images\/search\?rpt=imageview&cbir_id=123%2Fabc/);
  assert.equal(found.tags[0], 'Тестовый объект');
});

test('Yandex: keeps the result link when reading its page times out', async () => {
  const found = await search.yandex(Buffer.from('jpg'), { fetchImpl: async (_url, opts) => {
    if (opts.method === 'POST') return reply({ blocks: [{ params: { cbirId: '123/abc', originalImageUrl: 'https://avatars.mds.yandex.net/example' } }] });
    throw new Error('timeout');
  } });
  assert.match(found.page, /cbir_id=123%2Fabc/);
  assert.deepEqual(found.sites, []);
});

test('Yandex: extracts visual matches with their source pages', () => {
  const html = '<li class="CbirSites-Item"><img class="Image Thumb-Image" src="//avatars.mds.yandex.net/i?id=123&amp;n=13" alt="Похожая картинка"/><div class="CbirSites-ItemTitle"><a href="https://example.com/source">Источник</a></div></li>';
  const found = search.parseYandex(html.replace(/&amp;/g, '&'));
  assert.deepEqual(found.images, [{ image: 'https://avatars.mds.yandex.net/i?id=123&n=13', url: 'https://example.com/source', title: 'Похожая картинка' }]);
});

test('the brief: names only from what was found, else "say so"', () => {
  assert.match(search.brief({ anime: null, sauce: [], yandex: { tags: ['ребекка киберпанк'], sites: [] }, errors: [] }), /shows: ребекка киберпанк/);
  assert.match(search.brief({ anime: null, sauce: [], yandex: null, errors: ['Yandex: HTTP 403'] }), /Nothing found[\s\S]*do not guess/);
});
