'use strict';
// Her internet: results read off DuckDuckGo's HTML, pages turned into text, the fast lookup, all with the network faked.
const test = require('node:test');
const assert = require('node:assert/strict');
const web = require('../src/main/web');

test('named web navigation needs one matching site and ignores similar host names', () => {
  const similar = { url: 'https://funpay.example.org/' };
  const site = { url: 'https://funpay.com/en/' };
  assert.equal(web.matchingSite('FunPay', [similar, site]), 'https://funpay.com');
  assert.equal(web.matchingSite('FunPay', [similar]), null);
  assert.equal(web.matchingSite('FunPay', [site, { url: 'https://funpay.ru/' }]), null);
});

const DUCK = `<div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fedgerunners&amp;rut=x">Cyberpunk: <b>Edgerunners</b> 2</a>
<a class="result__snippet" href="#">Season 2 is coming &amp; more.</a></div>
<div class="result"><a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=x">Ad</a></div>
<div class="result"><a class="result__a" href="https://second.org/page">Second</a><div class="result__snippet">Two</div></div>`;

test('DuckDuckGo results: real addresses, no ads, plain text', () => {
  const r = web.parseDuck(DUCK);
  assert.deepEqual(r.map((x) => x.url), ['https://example.com/edgerunners', 'https://second.org/page']);
  assert.equal(r[0].title, 'Cyberpunk: Edgerunners 2');
  assert.equal(r[0].snippet, 'Season 2 is coming & more.');
});

test('a page as text: no scripts, menus or tags', () => {
  const p = web.htmlToText('<html><head><title>Курс доллара</title><script>x=1</script></head><body><nav>menu</nav><h1>Курс</h1><p>Сегодня 92,5&nbsp;₽</p><ul><li>один</li></ul></body></html>');
  assert.equal(p.title, 'Курс доллара');
  assert.match(p.text, /Сегодня 92,5 ₽/);
  assert.match(p.text, /• один/);
  assert.doesNotMatch(p.text, /x=1|menu/);
});

test('lookup: results and the first pages read in one go, then from the cache', async () => {
  let calls = 0;
  web._setFetch(async (url) => {
    calls++;
    const reply = (body, type = 'text/html; charset=utf-8') => ({ ok: true, status: 200, headers: { get: () => type }, arrayBuffer: async () => Buffer.from(body) });
    if (url.includes('duckduckgo')) return reply(DUCK);
    if (url.includes('wikipedia')) return reply(JSON.stringify({ query: { search: [{ title: 'Cyberpunk Edgerunners', snippet: 'an <span>anime</span>' }] } }), 'application/json');
    return reply(`<html><title>${url}</title><body><p>Text of ${url}</p></body></html>`);
  });
  const found = await web.lookup('edgerunners 2');
  assert.equal(found.results.length, 3);
  assert.equal(found.pages.length, 2);
  assert.match(web.brief(found), /\[1\] Cyberpunk: Edgerunners 2 — https:\/\/example.com\/edgerunners/);
  assert.match(web.brief(found), /Text of https:\/\/second.org\/page/);
  const before = calls;
  await web.lookup('edgerunners 2');
  assert.equal(calls, before, 'the same question: from the cache');
});
